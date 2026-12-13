-- Cruce automático requerimientos ↔ inmuebles (2026-12-13)
-- Se puede correr más de una vez sin romper nada. No borra datos.
--
-- 1) Moneda del presupuesto de cada requerimiento (los existentes quedan en dólares).
alter table requerimientos
  add column if not exists moneda text not null default 'usd' check (moneda in ('usd', 'bob'));

-- Cuándo se calcularon por última vez sus coincidencias (para no recalcular de más).
alter table requerimientos
  add column if not exists fecha_ultimo_cruce timestamptz;

-- 2) Tipo de cambio para comparar bolivianos con dólares (lo puede cambiar el gerente desde la app).
insert into configuracion_sistema (clave, valor, descripcion)
values ('tipo_cambio_bob_usd', '11.90', 'Bolivianos por dólar, para comparar precios y presupuestos en el cruce')
on conflict (clave) do nothing;

drop policy if exists "Gerente puede actualizar configuración" on configuracion_sistema;
create policy "Gerente puede actualizar configuración"
  on configuracion_sistema for update
  using (es_gerente_operaciones())
  with check (es_gerente_operaciones());

-- 3) Coincidencias guardadas: qué inmueble (propio o referencia externa) le aplica
--    a qué requerimiento, y qué hizo el asesor con eso.
create table if not exists coincidencias (
  id bigint generated always as identity primary key,
  requerimiento_id bigint not null references requerimientos(id) on delete cascade,
  inmueble_id bigint references inmuebles(id) on delete cascade,
  referencia_id bigint references referencias_externas(id) on delete cascade,

  -- nueva = todavía no se ofreció; ofrecido; le_interesa; no_le_sirve
  estado text not null default 'nueva'
    check (estado in ('nueva', 'ofrecido', 'le_interesa', 'no_le_sirve')),
  precio_arriba boolean not null default false, -- se pasa del presupuesto hasta un 10 %
  vigente boolean not null default true,        -- false si en el último cálculo ya no aplica

  fecha_deteccion timestamptz not null default now(),
  fecha_calculo timestamptz not null default now(),
  fecha_estado timestamptz,
  usuario_estado_id bigint references usuarios(id),

  -- Para las re-ofertas por WhatsApp (Chatwoot) más adelante.
  fecha_ultimo_envio timestamptz,
  canal_ultimo_envio text,

  constraint coincidencias_un_candidato check ((inmueble_id is null) <> (referencia_id is null)),
  constraint coincidencias_req_inmueble unique (requerimiento_id, inmueble_id),
  constraint coincidencias_req_referencia unique (requerimiento_id, referencia_id)
);

create index if not exists coincidencias_inmueble_idx on coincidencias (inmueble_id);
create index if not exists coincidencias_referencia_idx on coincidencias (referencia_id);

alter table coincidencias enable row level security;

drop policy if exists "Usuarios InmoRed pueden leer coincidencias" on coincidencias;
create policy "Usuarios InmoRed pueden leer coincidencias"
  on coincidencias for select
  using (es_usuario_inmored());

drop policy if exists "Usuarios InmoRed pueden marcar coincidencias" on coincidencias;
create policy "Usuarios InmoRed pueden marcar coincidencias"
  on coincidencias for update
  using (es_usuario_inmored())
  with check (es_usuario_inmored());

-- Para que la app reconozca la tabla nueva enseguida.
notify pgrst, 'reload schema';
