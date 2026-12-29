-- =============================================================================
-- Catálogo público: fotos sin logo, registro de PDF solicitados y avisos
-- =============================================================================
-- Pegar TODO en el SQL Editor de Supabase y correrlo una sola vez, ANTES de
-- publicar el código. No borra ni cambia inmuebles, fotos ni usuarios: agrega
-- dos tablas, una columna y un tipo de imagen. Se puede volver a correr.
-- =============================================================================

-- 1. Tercer tipo de imagen: 'catalogo' (sin logo, la primera es el resumen) ----
alter table material_redes_imagenes drop constraint if exists material_redes_imagenes_tipo_check;
alter table material_redes_imagenes
  add constraint material_redes_imagenes_tipo_check check (tipo in ('arte', 'foto', 'catalogo'));

-- 2. Quién solicitó cada PDF ---------------------------------------------------
create table if not exists solicitudes_pdf (
  id bigint generated always as identity primary key,
  material_id bigint references material_redes(id) on delete set null,
  inmueble_nombre text not null, -- se conserva aunque después se borre el inmueble
  nombre text not null check (char_length(nombre) between 1 and 60),
  telefono text not null check (char_length(telefono) between 7 and 25),
  empresa text check (char_length(empresa) <= 60),
  origen text, -- huella irreversible de la conexión, solo para frenar abusos
  fecha timestamptz not null default now()
);

create index if not exists solicitudes_pdf_fecha_idx on solicitudes_pdf (fecha desc);
create index if not exists solicitudes_pdf_material_idx on solicitudes_pdf (material_id, fecha desc);

alter table solicitudes_pdf enable row level security;

-- El equipo la lee con sesión. Nadie escribe desde el navegador: anota el servidor.
revoke all on solicitudes_pdf from anon, authenticated;
grant select on solicitudes_pdf to authenticated;
grant all on solicitudes_pdf to service_role;

drop policy if exists solicitudes_pdf_ver on solicitudes_pdf;
create policy solicitudes_pdf_ver on solicitudes_pdf for select to authenticated
  using (es_usuario_inmored());

-- 3. Cuenta de Gmail que manda los avisos ---------------------------------------
-- RLS activado y SIN políticas: solo la lee el servidor.
create table if not exists integracion_correo (
  id smallint primary key default 1 check (id = 1),
  cuenta_email text,
  refresh_token text not null,
  conectado_por integer references usuarios(id),
  fecha_conexion timestamptz not null default now()
);
alter table integracion_correo enable row level security;
revoke all on integracion_correo from anon, authenticated;
grant all on integracion_correo to service_role;

-- 4. Quién recibe los avisos: Romano y Cecilia ----------------------------------
alter table usuarios add column if not exists avisos_catalogo boolean not null default false;

create or replace function proteger_avisos_catalogo()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Desde la app nadie se lo puede cambiar: solo desde el SQL Editor.
  if auth.uid() is not null then
    new.avisos_catalogo := old.avisos_catalogo;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_proteger_avisos_catalogo on usuarios;
create trigger trg_proteger_avisos_catalogo
  before update on usuarios
  for each row execute function proteger_avisos_catalogo();

update usuarios
   set avisos_catalogo = true
 where lower(trim(email)) = 'romanonunez@outlook.com'
    or nombre ilike '%cecilia%gabriel%';

notify pgrst, 'reload schema';

-- 5. Para revisar (no cambia nada): deben salir Romano y Cecilia con el correo
--    donde quieren recibir los avisos.
select u.nombre, u.email as correo_para_avisos, r.nombre as rol, u.activo
from usuarios u left join roles r on r.id = u.rol_id
where u.avisos_catalogo;
