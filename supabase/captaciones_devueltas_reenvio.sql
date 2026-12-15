-- Captaciones devueltas: el asesor corrige y reenvía a revisión.
-- Se puede correr más de una vez (idempotente). Solo AGREGA una tabla,
-- permisos y un control; no modifica ni borra datos existentes.
-- Usa las funciones que ya existen: es_usuario_inmored(), usuario_actual_id()
-- y es_gerente_operaciones() (ver redes_sociales.sql).

-- 1. Historial de reenvíos del asesor (cada reenvío abre una ronda nueva).
--    Las devoluciones de la aprobadora siguen en observaciones_captacion.
CREATE TABLE IF NOT EXISTS reenvios_captacion (
  id            SERIAL PRIMARY KEY,
  solicitud_id  INTEGER NOT NULL REFERENCES solicitudes_captacion(id) ON DELETE CASCADE,
  asesor_id     INTEGER NOT NULL REFERENCES usuarios(id),
  ronda         SMALLINT NOT NULL,          -- ronda de revisión que abre este reenvío (2, 3, ...)
  comentario    TEXT,                       -- comentario opcional del asesor para la aprobadora
  fecha         TIMESTAMP NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reenvios_captacion_solicitud_idx ON reenvios_captacion (solicitud_id);
CREATE INDEX IF NOT EXISTS solicitudes_captacion_asesor_estado_idx ON solicitudes_captacion (asesor_id, estado);

ALTER TABLE reenvios_captacion ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS reenvios_captacion_ver ON reenvios_captacion;
CREATE POLICY reenvios_captacion_ver ON reenvios_captacion
  FOR SELECT USING (es_usuario_inmored());

-- Solo el asesor dueño de la solicitud registra sus reenvíos.
DROP POLICY IF EXISTS reenvios_captacion_insertar ON reenvios_captacion;
CREATE POLICY reenvios_captacion_insertar ON reenvios_captacion
  FOR INSERT WITH CHECK (
    asesor_id = usuario_actual_id()
    AND EXISTS (
      SELECT 1 FROM solicitudes_captacion s
      WHERE s.id = solicitud_id AND s.asesor_id = usuario_actual_id()
    )
  );

-- 2. Permisos para que el asesor corrija SU solicitud mientras está devuelta.
--    (Son permisos adicionales: no quitan ninguno de los que ya existan.)
DROP POLICY IF EXISTS solicitudes_asesor_corrige_devuelta ON solicitudes_captacion;
CREATE POLICY solicitudes_asesor_corrige_devuelta ON solicitudes_captacion
  FOR UPDATE
  USING (asesor_id = usuario_actual_id() AND estado = 'devuelto')
  WITH CHECK (asesor_id = usuario_actual_id() AND estado IN ('devuelto', 'pendiente'));

DROP POLICY IF EXISTS propietarios_asesor_corrige_devuelta ON propietarios;
CREATE POLICY propietarios_asesor_corrige_devuelta ON propietarios
  FOR UPDATE
  USING (EXISTS (
    SELECT 1 FROM solicitudes_captacion s
    WHERE s.propietario_id = propietarios.id
      AND s.asesor_id = usuario_actual_id()
      AND s.estado = 'devuelto'
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM solicitudes_captacion s
    WHERE s.propietario_id = propietarios.id
      AND s.asesor_id = usuario_actual_id()
      AND s.estado = 'devuelto'
  ));

DROP POLICY IF EXISTS documentos_solicitud_asesor_agrega ON documentos_solicitud;
CREATE POLICY documentos_solicitud_asesor_agrega ON documentos_solicitud
  FOR INSERT WITH CHECK (EXISTS (
    SELECT 1 FROM solicitudes_captacion s
    WHERE s.id = solicitud_id AND s.asesor_id = usuario_actual_id()
  ));

DROP POLICY IF EXISTS documentos_solicitud_asesor_reemplaza ON documentos_solicitud;
CREATE POLICY documentos_solicitud_asesor_reemplaza ON documentos_solicitud
  FOR UPDATE
  USING (EXISTS (
    SELECT 1 FROM solicitudes_captacion s
    WHERE s.id = solicitud_id AND s.asesor_id = usuario_actual_id() AND s.estado = 'devuelto'
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM solicitudes_captacion s
    WHERE s.id = solicitud_id AND s.asesor_id = usuario_actual_id() AND s.estado = 'devuelto'
  ));

-- 3. Control en la base de datos: fuera del gerente de operaciones (y del
--    servidor, que entra sin usuario), una solicitud solo se puede cambiar
--    mientras está DEVUELTA, y solo para corregirla o reenviarla.
--    Así una rechazada o aprobada no se puede editar desde el navegador.
CREATE OR REPLACE FUNCTION proteger_solicitud_captacion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL OR es_gerente_operaciones() THEN
    RETURN NEW;
  END IF;

  IF OLD.estado <> 'devuelto' THEN
    RAISE EXCEPTION 'Esta solicitud está en estado "%" y no se puede modificar.', OLD.estado;
  END IF;
  IF NEW.estado NOT IN ('devuelto', 'pendiente') THEN
    RAISE EXCEPTION 'El asesor solo puede reenviar la solicitud a revisión.';
  END IF;
  IF NEW.asesor_id IS DISTINCT FROM OLD.asesor_id
     OR NEW.motivo_rechazo IS DISTINCT FROM OLD.motivo_rechazo
     OR NEW.motivo_cierre IS DISTINCT FROM OLD.motivo_cierre THEN
    RAISE EXCEPTION 'No se pueden cambiar el asesor ni los motivos de rechazo.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_proteger_solicitud_captacion ON solicitudes_captacion;
CREATE TRIGGER trg_proteger_solicitud_captacion
  BEFORE UPDATE ON solicitudes_captacion
  FOR EACH ROW EXECUTE FUNCTION proteger_solicitud_captacion();

NOTIFY pgrst, 'reload schema';
