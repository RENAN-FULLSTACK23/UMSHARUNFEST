-- Ejecutar únicamente en la nueva D1 vinculada como DJ_MENORES.
CREATE TABLE IF NOT EXISTS inscripciones (
  id TEXT PRIMARY KEY,
  nombres TEXT NOT NULL,
  apellidos TEXT NOT NULL,
  tipo_documento TEXT NOT NULL CHECK (tipo_documento = 'DNI'),
  documento TEXT NOT NULL UNIQUE CHECK (length(documento) = 8 AND documento NOT GLOB '*[^0-9]*'),
  edad INTEGER NOT NULL CHECK (edad BETWEEN 10 AND 16),
  ciudad TEXT NOT NULL,
  celular TEXT NOT NULL,
  categoria TEXT NOT NULL CHECK (categoria = 'INFANTIL Y JUVENIL LIBRE'),
  team TEXT,
  distancia INTEGER NOT NULL CHECK (distancia = 6),
  monto_centimos INTEGER NOT NULL CHECK (monto_centimos = 2500),
  metodo_pago TEXT NOT NULL CHECK (metodo_pago = 'YAPE'),
  voucher_key TEXT NOT NULL UNIQUE,
  estado TEXT NOT NULL CHECK (estado IN ('PENDIENTE', 'CONFIRMADO', 'OBSERVADO')),
  consentimiento INTEGER NOT NULL CHECK (consentimiento = 1),
  fecha_registro TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS declaraciones (
  inscripcion_id TEXT PRIMARY KEY REFERENCES inscripciones(id) ON DELETE CASCADE,
  tutor_nombre TEXT NOT NULL,
  tutor_dni TEXT NOT NULL CHECK (length(tutor_dni) = 8 AND tutor_dni NOT GLOB '*[^0-9]*'),
  tutor_vinculo TEXT NOT NULL CHECK (tutor_vinculo IN ('Madre', 'Padre', 'Tutor legal')),
  tutor_celular TEXT NOT NULL,
  emergencia_nombre TEXT NOT NULL,
  emergencia_telefono TEXT NOT NULL,
  lugar_firma TEXT NOT NULL,
  fecha_firma TEXT NOT NULL,
  version_pdf TEXT NOT NULL,
  aceptada INTEGER NOT NULL CHECK (aceptada = 1),
  recibida_en TEXT NOT NULL
);

-- El panel también crea esta tabla la primera vez que se consulta el registro de menores.
CREATE TABLE IF NOT EXISTS umsha_dj_aprobaciones (
  inscripcion_id TEXT PRIMARY KEY REFERENCES declaraciones(inscripcion_id) ON DELETE CASCADE,
  aprobada_en INTEGER NOT NULL,
  actor TEXT NOT NULL
) WITHOUT ROWID;
