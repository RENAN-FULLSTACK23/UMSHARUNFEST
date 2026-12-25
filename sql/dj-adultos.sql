-- Solo para la D1 existente INSCRIPCIONES (umsha-runfest-db).
-- La aplicación crea estas tablas automáticamente. Este archivo es opcional.
CREATE TABLE IF NOT EXISTS declaraciones (
  inscripcion_id TEXT PRIMARY KEY REFERENCES inscripciones(id) ON DELETE CASCADE,
  emergencia_nombre TEXT NOT NULL,
  emergencia_telefono TEXT NOT NULL,
  lugar_firma TEXT NOT NULL,
  fecha_firma TEXT NOT NULL,
  version_pdf TEXT NOT NULL,
  aceptada INTEGER NOT NULL CHECK (aceptada = 1),
  recibida_en TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS umsha_dj_aprobaciones (
  inscripcion_id TEXT PRIMARY KEY REFERENCES declaraciones(inscripcion_id) ON DELETE CASCADE,
  aprobada_en INTEGER NOT NULL,
  actor TEXT NOT NULL
) WITHOUT ROWID;

-- El panel de adultos crea esta tabla en su primera consulta.
CREATE TABLE IF NOT EXISTS umsha_dj_enlaces (
  inscripcion_id TEXT PRIMARY KEY REFERENCES inscripciones(id) ON DELETE CASCADE,
  nonce TEXT NOT NULL,
  token_hash TEXT UNIQUE NOT NULL,
  creado_por TEXT NOT NULL,
  creado_en INTEGER NOT NULL,
  expira_en INTEGER NOT NULL,
  utilizado_en INTEGER,
  intentos INTEGER NOT NULL DEFAULT 0,
  permiso_hash TEXT,
  permiso_hasta INTEGER
) WITHOUT ROWID;
