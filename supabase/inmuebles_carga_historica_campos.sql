-- Carga histórica: campos nuevos en inmuebles (2026-12-16)
-- Exclusiva, moneda del precio (USD/BOB), tipo de cambio oficial o preferencial,
-- superficie de terreno y de construcción en m², y expensas.
-- Solo AGREGA columnas: no modifica ni borra datos existentes.
-- Los inmuebles que ya están cargados quedan en dólares, con tipo de cambio
-- oficial, sin exclusiva y sin expensas (que es lo que se asumía hasta hoy).

ALTER TABLE inmuebles
  ADD COLUMN IF NOT EXISTS exclusiva                BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS moneda_precio            VARCHAR(3) NOT NULL DEFAULT 'usd',
  ADD COLUMN IF NOT EXISTS tipo_cambio_oficial      BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS tipo_cambio_preferencial NUMERIC(8,2),
  ADD COLUMN IF NOT EXISTS superficie_terreno_m2    NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS superficie_construida_m2 NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS tiene_expensas           BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS expensas_monto           NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS expensas_moneda          VARCHAR(3);

-- Valores permitidos (usd/bob, igual que requerimientos y referencias externas).
ALTER TABLE inmuebles DROP CONSTRAINT IF EXISTS inmuebles_moneda_precio_chk;
ALTER TABLE inmuebles ADD CONSTRAINT inmuebles_moneda_precio_chk
  CHECK (moneda_precio IN ('usd', 'bob'));

ALTER TABLE inmuebles DROP CONSTRAINT IF EXISTS inmuebles_expensas_moneda_chk;
ALTER TABLE inmuebles ADD CONSTRAINT inmuebles_expensas_moneda_chk
  CHECK (expensas_moneda IS NULL OR expensas_moneda IN ('usd', 'bob'));

ALTER TABLE inmuebles DROP CONSTRAINT IF EXISTS inmuebles_tipo_cambio_pref_chk;
ALTER TABLE inmuebles ADD CONSTRAINT inmuebles_tipo_cambio_pref_chk
  CHECK (tipo_cambio_preferencial IS NULL OR tipo_cambio_preferencial > 0);

NOTIFY pgrst, 'reload schema';
