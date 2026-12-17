-- =============================================================================
-- InmoRed — Eliminar inmuebles (solo Romano y Cecilia) + quién cargó cada uno
-- =============================================================================
-- Pegar TODO en el SQL Editor de Supabase y correrlo una sola vez.
-- No borra ningún inmueble ni ningún dato: solo agrega columnas, permisos y
-- reglas nuevas. Se puede volver a correr sin problema.
-- =============================================================================

-- 1. Quién puede eliminar inmuebles ---------------------------------------------
alter table usuarios add column if not exists puede_eliminar_inmuebles boolean not null default false;

update usuarios
   set puede_eliminar_inmuebles = true
 where lower(trim(email)) = 'romanonunez@outlook.com'
    or nombre ilike '%cecilia%gabriel%';

create or replace function puede_eliminar_inmuebles()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select u.puede_eliminar_inmuebles and u.activo
    from usuarios u
    where u.id = usuario_actual_id()
  ), false);
$$;

-- Nadie puede darse este permiso a sí mismo desde la app: solo se cambia acá,
-- en el SQL Editor.
create or replace function proteger_permiso_eliminar()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null
     and new.puede_eliminar_inmuebles is distinct from old.puede_eliminar_inmuebles then
    new.puede_eliminar_inmuebles := old.puede_eliminar_inmuebles;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_proteger_permiso_eliminar on usuarios;
create trigger trg_proteger_permiso_eliminar
  before update on usuarios
  for each row execute function proteger_permiso_eliminar();

-- 2. Regla de la base de datos: solo ellas dos borran inmuebles -----------------
-- Se quitan reglas de borrado anteriores (si las hubiera) y queda una sola.
do $$
declare p record;
begin
  for p in select policyname from pg_policies
           where schemaname = 'public' and tablename = 'inmuebles' and cmd = 'DELETE'
  loop
    execute format('drop policy %I on inmuebles', p.policyname);
  end loop;
end $$;

create policy "Solo autorizados eliminan inmuebles"
  on inmuebles for delete
  using (puede_eliminar_inmuebles());

-- 3. Función que elimina un inmueble con todo lo suyo ---------------------------
-- Borra fotos, artes, copys, coincidencias, publicaciones y, si es un histórico
-- vendido/alquilado, su cierre y comisión. Si algo falla, no borra nada.
-- No toca la solicitud de captación original, ni los archivos de Storage, ni la
-- carpeta de Google Drive.
create or replace function eliminar_inmueble(p_inmueble_id bigint)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  t text;
begin
  if not puede_eliminar_inmuebles() then
    raise exception 'No tienes permiso para eliminar inmuebles.';
  end if;

  if not exists (select 1 from inmuebles where id = p_inmueble_id) then
    raise exception 'El inmueble ya no existe.';
  end if;

  if to_regclass('public.cierres') is not null then
    if to_regclass('public.comisiones_detalle') is not null then
      delete from comisiones_detalle
       where cierre_id in (select id from cierres where inmueble_id = p_inmueble_id);
    end if;
    delete from cierres where inmueble_id = p_inmueble_id;
  end if;

  foreach t in array array['fotografias_inmueble', 'artes_inmueble', 'copy_redes',
                           'coincidencias', 'publicaciones_redes']
  loop
    if exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = t and column_name = 'inmueble_id') then
      execute format('delete from %I where inmueble_id = $1', t) using p_inmueble_id;
    end if;
  end loop;

  delete from inmuebles where id = p_inmueble_id;
end;
$$;

revoke all on function eliminar_inmueble(bigint) from public, anon;
grant execute on function eliminar_inmueble(bigint) to authenticated;

-- 4. Quién cargó cada inmueble y cuándo -----------------------------------------
alter table inmuebles add column if not exists creado_por_usuario_id integer;
alter table inmuebles add column if not exists creado_en timestamptz;

-- Inmuebles que ya existen:
-- a) Los que vienen de una solicitud aprobada: el asesor que envió la solicitud
--    y la fecha en que se aprobó.
update inmuebles i
   set creado_por_usuario_id = s.asesor_id,
       creado_en = coalesce(i.creado_en, i.fecha_creacion::timestamptz)
  from solicitudes_captacion s
 where s.id = i.solicitud_id
   and i.creado_por_usuario_id is null;

-- b) Los de carga histórica: quien subió el primer arte o copy al cargarlo
--    (si no subió ninguno, queda sin autor). La fecha de carga no se guardaba,
--    así que queda vacía.
update inmuebles i
   set creado_por_usuario_id = x.autor_id
  from (
    select inmueble_id, (array_agg(autor_id order by id))[1] as autor_id
    from (
      select inmueble_id, autor_id, id from artes_inmueble where autor_id is not null
      union all
      select inmueble_id, autor_id, id from copy_redes where autor_id is not null
    ) a
    group by inmueble_id
  ) x
 where x.inmueble_id = i.id
   and i.solicitud_id is null
   and i.creado_por_usuario_id is null;

-- De ahora en adelante se completa solo al crear el inmueble, y no se puede
-- cambiar después.
create or replace function registrar_autor_inmueble()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    new.creado_por_usuario_id := coalesce(new.creado_por_usuario_id, usuario_actual_id());
    new.creado_en := now();
  else
    new.creado_por_usuario_id := old.creado_por_usuario_id;
    new.creado_en := old.creado_en;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_registrar_autor_inmueble on inmuebles;
create trigger trg_registrar_autor_inmueble
  before insert or update on inmuebles
  for each row execute function registrar_autor_inmueble();

notify pgrst, 'reload schema';

-- 5. Comprobación: tienen que aparecer exactamente 2 personas -------------------
select nombre, email from usuarios where puede_eliminar_inmuebles order by nombre;
