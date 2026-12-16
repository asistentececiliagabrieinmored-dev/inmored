-- Seguridad de los datos de propietarios (2026-12-15)
--
-- Auditoría con la clave pública de la app (la que cualquiera puede ver en el
-- navegador), sin iniciar sesión:
--   * Tablas (propietarios, solicitudes_captacion, documentos_solicitud,
--     inmuebles, usuarios, etc.): devuelven 0 filas. Bien.
--   * Bucket "documentos-privados": no se puede listar. Bien.
--   * Bucket público "documentos": SE PUEDE LISTAR sin sesión, y tiene una
--     carpeta "solicitudes/2" con la foto de un carnet de propietario y un
--     documento, subidos antes de que los documentos pasaran al bucket privado.
--
-- Este script:
--   1. Borra TODAS las reglas actuales de Storage de los dos buckets
--      ("documentos" y "documentos-privados") y las vuelve a crear para que
--      solo usuarios de InmoRed con sesión puedan listar, subir o borrar.
--      Las fotos y artes de marketing se siguen viendo por su enlace público
--      (eso no depende de estas reglas), así que Redes Sociales y las fichas
--      siguen funcionando igual.
--   2. Se asegura de que "documentos-privados" siga siendo privado.
--   3. Al final muestra información para revisar (no cambia nada).
--
-- No borra ningún archivo ni ningún dato.

-- 1. Reglas de Storage --------------------------------------------------------

DO $$
DECLARE
  p record;
BEGIN
  FOR p IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND (coalesce(qual, '') ILIKE '%documentos%' OR coalesce(with_check, '') ILIKE '%documentos%')
  LOOP
    EXECUTE format('DROP POLICY %I ON storage.objects', p.policyname);
  END LOOP;
END $$;

-- Bucket público "documentos" (fotos, artes, material de redes)
CREATE POLICY "InmoRed lista documentos"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'documentos' AND es_usuario_inmored());

CREATE POLICY "InmoRed sube documentos"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'documentos' AND es_usuario_inmored());

CREATE POLICY "InmoRed actualiza documentos"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'documentos' AND es_usuario_inmored())
  WITH CHECK (bucket_id = 'documentos' AND es_usuario_inmored());

CREATE POLICY "InmoRed borra documentos"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'documentos' AND es_usuario_inmored());

-- Bucket privado "documentos-privados" (carnets, folios, contratos)
-- Leer (para generar el enlace temporal) y subir. Nadie borra desde la app.
CREATE POLICY "InmoRed lee documentos privados"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'documentos-privados' AND es_usuario_inmored());

CREATE POLICY "InmoRed sube documentos privados"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'documentos-privados' AND es_usuario_inmored());

-- 2. El bucket privado sigue privado -----------------------------------------

UPDATE storage.buckets SET public = false WHERE id = 'documentos-privados';

-- 3. Para revisar (no cambia nada) --------------------------------------------
-- Copiá el resultado y pasáselo a Claude.

SELECT 'tabla sin RLS' AS revisar, tablename AS nombre, '' AS detalle
FROM pg_tables
WHERE schemaname = 'public' AND rowsecurity = false
UNION ALL
SELECT 'regla abierta a anónimos', tablename || ' / ' || policyname, cmd
FROM pg_policies
WHERE schemaname = 'public' AND (roles @> ARRAY['anon']::name[] OR roles @> ARRAY['public']::name[])
  AND coalesce(qual, with_check, '') NOT ILIKE '%es_usuario_inmored%'
  AND coalesce(qual, with_check, '') NOT ILIKE '%usuario_actual_id%'
  AND coalesce(qual, with_check, '') NOT ILIKE '%auth.%'
UNION ALL
SELECT 'función', p.proname, pg_get_functiondef(p.oid)
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN ('es_usuario_inmored', 'vincular_usuario_nuevo')
UNION ALL
SELECT 'función del trigger de usuarios nuevos', p.proname, pg_get_functiondef(p.oid)
FROM pg_trigger t
JOIN pg_proc p ON p.oid = t.tgfoid
WHERE t.tgname = 'trg_vincular_usuario_nuevo';
