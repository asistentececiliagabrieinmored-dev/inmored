-- Carpetas de Google Drive por captación (creación y movimiento automáticos).
-- Solo AGREGA columnas y una tabla nueva: no modifica ni borra datos existentes.

-- 1. Enlace a la carpeta de cada captación
ALTER TABLE solicitudes_captacion
  ADD COLUMN IF NOT EXISTS carpeta_drive_id  TEXT,
  ADD COLUMN IF NOT EXISTS carpeta_drive_url TEXT,
  ADD COLUMN IF NOT EXISTS motivo_cierre     VARCHAR(40); -- motivo corto cuando la captación queda incompleta (rechazo)

ALTER TABLE inmuebles
  ADD COLUMN IF NOT EXISTS carpeta_drive_id  TEXT,
  ADD COLUMN IF NOT EXISTS carpeta_drive_url TEXT,
  ADD COLUMN IF NOT EXISTS resultado_cierre  VARCHAR(20), -- concretada | no_concretada (solo si estado = 'cerrado')
  ADD COLUMN IF NOT EXISTS motivo_cierre     VARCHAR(40), -- motivo corto si no se concretó
  ADD COLUMN IF NOT EXISTS nota_cierre       TEXT,
  ADD COLUMN IF NOT EXISTS fecha_cierre_captacion TIMESTAMP;

-- 2. Conexión con la cuenta de Google de InmoRed (una sola fila).
-- RLS activado y SIN políticas: nadie la puede leer desde el navegador,
-- solo el servidor con la service role key.
CREATE TABLE IF NOT EXISTS integracion_google_drive (
  id              SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  cuenta_email    TEXT,
  refresh_token   TEXT NOT NULL,
  carpeta_raiz_id TEXT,
  conectado_por   INTEGER REFERENCES usuarios(id),
  fecha_conexion  TIMESTAMP NOT NULL DEFAULT now()
);
ALTER TABLE integracion_google_drive ENABLE ROW LEVEL SECURITY;

NOTIFY pgrst, 'reload schema';
