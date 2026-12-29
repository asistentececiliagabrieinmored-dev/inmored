-- =============================================================================
-- InmoRed — Conversaciones: contactos que escriben, con responsable, etapa,
-- próximo paso e historial. El registro es manual (sin Chatwoot).
-- =============================================================================
-- Pegar TODO en el SQL Editor de Supabase y correrlo. Se puede volver a correr.
-- Solo AGREGA tablas, funciones y reglas: no modifica ni borra datos existentes.
--
-- Quién ve qué: cada persona ve las conversaciones de las que es responsable.
-- Los gerentes de operaciones y quienes pueden eliminar inmuebles (Romano y
-- Cecilia) ven las de todo el equipo.
-- Se escribe solo a través de las funciones de abajo, para que cada cambio
-- quede siempre en el historial con su autor y su fecha.
-- =============================================================================

-- 1. Tablas ---------------------------------------------------------------------
create table if not exists conversaciones (
  id bigint generated always as identity primary key,
  nombre text not null check (btrim(nombre) <> ''),
  telefono text,
  telefono_wa text,  -- número normalizado (591...), para detectar repetidos
  origen text not null default 'otro' check (origen in ('facebook', 'referido', 'letrero', 'otro')),
  necesidad text not null check (necesidad in ('busca', 'ofrece')),
  detalle text,
  responsable_id integer not null references usuarios(id),
  etapa text not null default 'nuevo' check (etapa in ('nuevo', 'buscando', 'ofrecido', 'visita', 'cerrado')),
  proximo_paso text check (proximo_paso in ('llamar', 'enviar_opciones', 'visitar')),
  proximo_paso_fecha timestamptz,
  requerimiento_id bigint references requerimientos(id) on delete set null,
  solicitud_id integer references solicitudes_captacion(id) on delete set null,
  creado_por_usuario_id integer references usuarios(id),
  fecha_creacion timestamptz not null default now(),
  fecha_actualizacion timestamptz not null default now(),
  -- Toda conversación abierta tiene un próximo paso agendado.
  constraint conversaciones_paso check (
    etapa = 'cerrado' or (proximo_paso is not null and proximo_paso_fecha is not null)
  )
);

-- Un mismo WhatsApp no puede tener dos conversaciones abiertas.
create unique index if not exists conversaciones_telefono_abierta_idx
  on conversaciones (telefono_wa) where telefono_wa is not null and etapa <> 'cerrado';
create index if not exists conversaciones_agenda_idx on conversaciones (responsable_id, proximo_paso_fecha);
create index if not exists conversaciones_requerimiento_idx on conversaciones (requerimiento_id);

create table if not exists conversacion_avances (
  id bigint generated always as identity primary key,
  conversacion_id bigint not null references conversaciones(id) on delete cascade,
  tipo text not null check (tipo in ('registro', 'escribi', 'llame', 'visitamos', 'no_contesto', 'oferta', 'conversion', 'cambio')),
  nota text,
  etapa text not null,
  usuario_id integer references usuarios(id),
  fecha timestamptz not null default now()
);
create index if not exists conversacion_avances_idx on conversacion_avances (conversacion_id, fecha desc);

-- 2. Permisos de lectura --------------------------------------------------------
create or replace function ve_todas_conversaciones()
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$
  select coalesce(es_usuario_inmored() and (es_gerente_operaciones() or puede_eliminar_inmuebles()), false);
$$;

create or replace function puede_ver_conversacion(p_id bigint)
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$
  select coalesce(es_usuario_inmored() and exists (
    select 1 from conversaciones c
    where c.id = p_id and (c.responsable_id = usuario_actual_id() or ve_todas_conversaciones())
  ), false);
$$;

alter table conversaciones enable row level security;
alter table conversacion_avances enable row level security;

drop policy if exists conversaciones_ver on conversaciones;
create policy conversaciones_ver on conversaciones for select
  using (es_usuario_inmored() and (responsable_id = usuario_actual_id() or ve_todas_conversaciones()));

drop policy if exists conversacion_avances_ver on conversacion_avances;
create policy conversacion_avances_ver on conversacion_avances for select
  using (puede_ver_conversacion(conversacion_id));

revoke insert, update, delete, truncate on conversaciones, conversacion_avances from anon, authenticated;
grant select on conversaciones, conversacion_avances to authenticated;

-- 3. Número repetido --------------------------------------------------------------
-- Dice quién atiende ese WhatsApp. El nombre y la ficha solo se muestran a
-- quien ya puede ver esa conversación.
create or replace function buscar_conversacion_por_telefono(p_telefono_wa text)
returns table (id bigint, nombre text, responsable text)
language sql stable security definer set search_path = public, pg_temp
as $$
  select case when puede_ver_conversacion(c.id) then c.id end,
         case when puede_ver_conversacion(c.id) then c.nombre end,
         u.nombre::text
  from conversaciones c join usuarios u on u.id = c.responsable_id
  where es_usuario_inmored() and c.telefono_wa = p_telefono_wa and c.etapa <> 'cerrado'
  limit 1;
$$;

-- 4. Registrar una conversación nueva ---------------------------------------------
create or replace function registrar_conversacion(
  p_nombre text, p_telefono text, p_telefono_wa text, p_origen text, p_necesidad text,
  p_detalle text, p_responsable_id integer, p_paso text, p_paso_fecha timestamptz
) returns bigint
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_id bigint;
begin
  if not coalesce(es_usuario_inmored(), false) or usuario_actual_id() is null then
    raise exception 'Tu usuario no tiene permiso para registrar conversaciones.';
  end if;
  if not exists (select 1 from usuarios where id = p_responsable_id and activo) then
    raise exception 'Elige un responsable activo.';
  end if;

  insert into conversaciones (nombre, telefono, telefono_wa, origen, necesidad, detalle,
                              responsable_id, proximo_paso, proximo_paso_fecha, creado_por_usuario_id)
  values (btrim(p_nombre), nullif(btrim(p_telefono), ''), nullif(p_telefono_wa, ''), p_origen, p_necesidad,
          nullif(btrim(p_detalle), ''), p_responsable_id, p_paso, p_paso_fecha, usuario_actual_id())
  returning id into v_id;

  insert into conversacion_avances (conversacion_id, tipo, nota, etapa, usuario_id)
  values (v_id, 'registro', nullif(btrim(p_detalle), ''), 'nuevo', usuario_actual_id());
  return v_id;
exception when unique_violation then
  raise exception 'Ese WhatsApp ya tiene una conversación abierta.';
end;
$$;

-- 5. Anotar un avance -------------------------------------------------------------
create or replace function anotar_avance_conversacion(
  p_id bigint, p_tipo text, p_nota text, p_etapa text, p_paso text, p_paso_fecha timestamptz
) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not puede_ver_conversacion(p_id) then
    raise exception 'No tienes permiso para cambiar esta conversación.';
  end if;
  if p_tipo not in ('escribi', 'llame', 'visitamos', 'no_contesto') then
    raise exception 'Elige qué hiciste.';
  end if;

  update conversaciones
     set etapa = p_etapa,
         proximo_paso = case when p_etapa = 'cerrado' then null else p_paso end,
         proximo_paso_fecha = case when p_etapa = 'cerrado' then null else p_paso_fecha end,
         fecha_actualizacion = now()
   where id = p_id;

  insert into conversacion_avances (conversacion_id, tipo, nota, etapa, usuario_id)
  values (p_id, p_tipo, nullif(btrim(p_nota), ''), p_etapa, usuario_actual_id());
exception when unique_violation then
  raise exception 'Ese WhatsApp ya tiene otra conversación abierta.';
end;
$$;

-- 6. Corregir los datos o cambiar el responsable -----------------------------------
create or replace function editar_conversacion(
  p_id bigint, p_nombre text, p_telefono text, p_telefono_wa text, p_origen text,
  p_necesidad text, p_detalle text, p_responsable_id integer
) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_antes conversaciones%rowtype;
begin
  if not puede_ver_conversacion(p_id) then
    raise exception 'No tienes permiso para cambiar esta conversación.';
  end if;
  select * into v_antes from conversaciones where id = p_id for update;
  if p_responsable_id is distinct from v_antes.responsable_id
     and not exists (select 1 from usuarios where id = p_responsable_id and activo) then
    raise exception 'Elige un responsable activo.';
  end if;

  update conversaciones
     set nombre = btrim(p_nombre), telefono = nullif(btrim(p_telefono), ''),
         telefono_wa = nullif(p_telefono_wa, ''), origen = p_origen, necesidad = p_necesidad,
         detalle = nullif(btrim(p_detalle), ''), responsable_id = p_responsable_id,
         fecha_actualizacion = now()
   where id = p_id;

  insert into conversacion_avances (conversacion_id, tipo, nota, etapa, usuario_id)
  values (p_id, 'cambio',
          case when p_responsable_id is distinct from v_antes.responsable_id
               then 'Pasó a ' || (select nombre from usuarios where id = p_responsable_id) || '.'
               else 'Se corrigieron los datos.' end,
          v_antes.etapa, usuario_actual_id());
exception when unique_violation then
  raise exception 'Ese WhatsApp ya tiene otra conversación abierta.';
end;
$$;

-- 7. Convertir en requerimiento o captación ----------------------------------------
create or replace function vincular_conversacion(
  p_id bigint, p_requerimiento_id bigint, p_solicitud_id integer
) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_etapa text;
begin
  if not puede_ver_conversacion(p_id) then
    raise exception 'No tienes permiso para cambiar esta conversación.';
  end if;
  if (p_requerimiento_id is null) = (p_solicitud_id is null) then
    raise exception 'Falta indicar el requerimiento o la captación.';
  end if;

  update conversaciones
     set requerimiento_id = coalesce(p_requerimiento_id, requerimiento_id),
         solicitud_id = coalesce(p_solicitud_id, solicitud_id),
         etapa = case when p_requerimiento_id is not null and etapa = 'nuevo' then 'buscando' else etapa end,
         fecha_actualizacion = now()
   where id = p_id
  returning etapa into v_etapa;

  insert into conversacion_avances (conversacion_id, tipo, nota, etapa, usuario_id)
  values (p_id, 'conversion',
          case when p_requerimiento_id is not null then 'Pasó a requerimiento.' else 'Pasó a captación.' end,
          v_etapa, usuario_actual_id());
end;
$$;

-- 8. Lo que se ofrece desde Coincidencias se anota solo -----------------------------
create or replace function anotar_oferta_en_conversacion()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_que text; v_conv record;
begin
  if new.fecha_ultimo_envio is not distinct from old.fecha_ultimo_envio
     and not (new.estado = 'ofrecido' and old.estado is distinct from 'ofrecido') then
    return new;
  end if;

  if new.inmueble_id is not null then
    select coalesce(nullif(i.nombre, ''), i.ubicacion) into v_que from inmuebles i where i.id = new.inmueble_id;
  else
    select coalesce(r.ubicacion, left(r.descripcion, 60)) into v_que from referencias_externas r where r.id = new.referencia_id;
  end if;

  for v_conv in
    update conversaciones
       set etapa = case when etapa in ('nuevo', 'buscando') then 'ofrecido' else etapa end,
           fecha_actualizacion = now()
     where requerimiento_id = new.requerimiento_id and etapa <> 'cerrado'
    returning id, etapa
  loop
    insert into conversacion_avances (conversacion_id, tipo, nota, etapa, usuario_id)
    values (v_conv.id, 'oferta',
            case when new.fecha_ultimo_envio is distinct from old.fecha_ultimo_envio
                 then 'Se le escribió por WhatsApp: ' else 'Se le ofreció: ' end
            || coalesce(v_que, 'un inmueble') || '.',
            v_conv.etapa, usuario_actual_id());
  end loop;
  return new;
exception when others then
  -- Un problema acá nunca debe impedir que se guarde la oferta.
  raise warning 'No se pudo anotar la oferta en la conversación: %', sqlerrm;
  return new;
end;
$$;

drop trigger if exists trg_anotar_oferta_en_conversacion on coincidencias;
create trigger trg_anotar_oferta_en_conversacion
  after update of estado, fecha_ultimo_envio on coincidencias
  for each row execute function anotar_oferta_en_conversacion();

-- 9. Solo usuarios con sesión pueden usar las funciones -----------------------------
revoke execute on function
  ve_todas_conversaciones(), puede_ver_conversacion(bigint), buscar_conversacion_por_telefono(text),
  registrar_conversacion(text, text, text, text, text, text, integer, text, timestamptz),
  anotar_avance_conversacion(bigint, text, text, text, text, timestamptz),
  editar_conversacion(bigint, text, text, text, text, text, text, integer),
  vincular_conversacion(bigint, bigint, integer)
from public, anon;
grant execute on function
  ve_todas_conversaciones(), puede_ver_conversacion(bigint), buscar_conversacion_por_telefono(text),
  registrar_conversacion(text, text, text, text, text, text, integer, text, timestamptz),
  anotar_avance_conversacion(bigint, text, text, text, text, timestamptz),
  editar_conversacion(bigint, text, text, text, text, text, text, integer),
  vincular_conversacion(bigint, bigint, integer)
to authenticated;

notify pgrst, 'reload schema';

-- 10. Para revisar (no cambia nada): quiénes verán las conversaciones de todos.
select u.nombre, r.nombre as rol, (r.nombre = 'gerente_operaciones' or u.puede_eliminar_inmuebles) as ve_todas
from usuarios u join roles r on r.id = u.rol_id
where u.activo
order by ve_todas desc, u.nombre;
