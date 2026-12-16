-- =============================================================================
-- Rol "asistente_administrativo" y su usuario
-- =============================================================================
-- Puede todo lo que hace un asesor (iniciar solicitudes de captación, ver
-- inmuebles, requerimientos, etc.) y además editar CUALQUIER inmueble de
-- Redes Sociales (no solo los suyos). NO aprueba captaciones y NO cambia el
-- estado Disponible / No disponible (eso sigue siendo solo del gerente).
--
-- ANTES de correr esto: crear el usuario en Supabase > Authentication >
-- Users > Add user > Create new user, con el correo asistente@inmored.local,
-- la contraseña elegida y "Auto Confirm User" marcado.
-- Si usas otro nombre de usuario, cambia el correo y el nombre en el paso 3.
-- =============================================================================

-- 1. Rol nuevo -----------------------------------------------------------------
insert into roles (nombre)
select 'asistente_administrativo'
where not exists (select 1 from roles where nombre = 'asistente_administrativo');

-- 2. Permiso para editar cualquier inmueble de Redes Sociales ------------------
create or replace function puede_editar_todo_redes()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from usuarios u
    join roles r on r.id = u.rol_id
    where u.id = usuario_actual_id()
      and u.activo
      and r.nombre in ('gerente_operaciones', 'asistente_administrativo')
  );
$$;

drop policy if exists "Autor o gerente pueden editar material de redes" on material_redes;
create policy "Autor o gerente pueden editar material de redes"
  on material_redes for update
  using (cargado_por_usuario_id = usuario_actual_id() or puede_editar_todo_redes())
  with check (cargado_por_usuario_id = usuario_actual_id() or puede_editar_todo_redes());

drop policy if exists "Autor o gerente pueden agregar imágenes de material de redes" on material_redes_imagenes;
create policy "Autor o gerente pueden agregar imágenes de material de redes"
  on material_redes_imagenes for insert
  with check (exists (
    select 1 from material_redes p
    where p.id = material_id
      and (p.cargado_por_usuario_id = usuario_actual_id() or puede_editar_todo_redes())
  ));

drop policy if exists "Autor o gerente pueden actualizar imágenes de material de redes" on material_redes_imagenes;
create policy "Autor o gerente pueden actualizar imágenes de material de redes"
  on material_redes_imagenes for update
  using (exists (
    select 1 from material_redes p
    where p.id = material_id
      and (p.cargado_por_usuario_id = usuario_actual_id() or puede_editar_todo_redes())
  ));

drop policy if exists "Autor o gerente pueden quitar imágenes de material de redes" on material_redes_imagenes;
create policy "Autor o gerente pueden quitar imágenes de material de redes"
  on material_redes_imagenes for delete
  using (exists (
    select 1 from material_redes p
    where p.id = material_id
      and (p.cargado_por_usuario_id = usuario_actual_id() or puede_editar_todo_redes())
  ));

-- 3. El usuario del asistente en la tabla usuarios ----------------------------
-- (cambia 'Asistente administrativo' por su nombre real si quieres)
insert into usuarios (nombre, email, rol_id, activo, auth_user_id)
select 'Asistente administrativo',
       'asistente@inmored.local',
       (select id from roles where nombre = 'asistente_administrativo'),
       true,
       (select id from auth.users where email = 'asistente@inmored.local')
where not exists (select 1 from usuarios where lower(email) = 'asistente@inmored.local');

-- Si la fila ya existía (por ejemplo, creada sola al dar de alta el usuario),
-- se le asigna el rol y se vincula igual.
update usuarios
set rol_id = (select id from roles where nombre = 'asistente_administrativo'),
    activo = true,
    auth_user_id = coalesce(auth_user_id, (select id from auth.users where email = 'asistente@inmored.local'))
where lower(email) = 'asistente@inmored.local';

NOTIFY pgrst, 'reload schema';

-- 4. Para revisar (no cambia nada): debe salir una fila con auth_user_id lleno
select u.id, u.nombre, u.email, r.nombre as rol, u.auth_user_id
from usuarios u join roles r on r.id = u.rol_id
where u.email = 'asistente@inmored.local';
