-- InmoRed — Redes Sociales: enlace de video de cada inmueble.
--
-- Guarda solo el ENLACE (YouTube no listado, Drive, TikTok, Instagram, etc.),
-- no el archivo. Los inmuebles ya cargados quedan sin video; no cambia ningún
-- otro dato. Los permisos son los mismos de siempre: edita quien lo cargó, el
-- gerente de operaciones o el asistente administrativo.
--
-- Para aplicarlo, pegar el contenido completo en el SQL Editor de Supabase y correrlo ahí.

alter table material_redes
  add column if not exists video_url text;

NOTIFY pgrst, 'reload schema';
