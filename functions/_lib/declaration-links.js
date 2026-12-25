const maxFailures = 5;
const encoder = new TextEncoder();
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');

export function linkSchema(db) {
  return db.prepare(`CREATE TABLE IF NOT EXISTS umsha_dj_enlaces (
    inscripcion_id TEXT PRIMARY KEY REFERENCES inscripciones(id) ON DELETE CASCADE,
    nonce TEXT NOT NULL, token_hash TEXT UNIQUE NOT NULL, creado_por TEXT NOT NULL,
    creado_en INTEGER NOT NULL, expira_en INTEGER NOT NULL, utilizado_en INTEGER,
    intentos INTEGER NOT NULL DEFAULT 0, permiso_hash TEXT, permiso_hasta INTEGER
  ) WITHOUT ROWID`);
}

async function digest(value) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));
}

// Reenviar el mismo enlace sin guardar el secreto en D1 ni reiniciar los intentos.
async function linkToken(secret, id, nonce) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = await crypto.subtle.sign('HMAC', key, encoder.encode('umsha:dj-adultos:v1:' + id + ':' + nonce));
  return hex(new Uint8Array(bytes));
}

const eligible = `i.tipo_documento = 'DNI' AND length(i.documento) = 8 AND i.edad >= 17
  AND i.categoria IN ('MUJERES LIBRE', 'VARONES LIBRE')
  AND a.deleted_at IS NULL AND COALESCE(a.purging, 0) = 0
  AND NOT EXISTS (SELECT 1 FROM declaraciones d WHERE d.inscripcion_id = i.id)`;
const participants = 'FROM inscripciones i LEFT JOIN umsha_admin_records a ON a.id = i.id';

export async function issueLink(db, secret, row, actor, renew) {
  if (!renew) {
    const current = await db.prepare(`SELECT e.nonce, e.token_hash, e.expira_en
      ${participants} JOIN umsha_dj_enlaces e ON e.inscripcion_id = i.id
      WHERE i.id = ? AND a.revision = ? AND ${eligible}
        AND e.utilizado_en IS NULL AND e.expira_en > unixepoch()`).bind(row.id, row.revision).first();
    if (current) {
      const token = await linkToken(secret, row.id, current.nonce);
      if (await digest(token) !== current.token_hash) return { renewRequired: true };
      return { token, expira_en: current.expira_en, revision: row.revision };
    }
  }
  const revision = crypto.randomUUID();
  const nonce = crypto.randomUUID();
  const token = await linkToken(secret, row.id, nonce);
  const hash = await digest(token);
  const [, issued] = await db.batch([
    db.prepare(`INSERT INTO umsha_admin_records (id, revision)
      SELECT i.id, ? ${participants} WHERE i.id = ? AND COALESCE(a.revision, '0') = ? AND ${eligible}
      ON CONFLICT(id) DO UPDATE SET revision = excluded.revision`).bind(revision, row.id, row.revision),
    db.prepare(`INSERT INTO umsha_dj_enlaces (inscripcion_id, nonce, token_hash, creado_por, creado_en, expira_en)
      SELECT id, ?, ?, ?, unixepoch(), unixepoch() + 259200 FROM umsha_admin_records WHERE id = ? AND revision = ?
      ON CONFLICT(inscripcion_id) DO UPDATE SET nonce = excluded.nonce, token_hash = excluded.token_hash,
        creado_por = excluded.creado_por, creado_en = excluded.creado_en, expira_en = excluded.expira_en,
        utilizado_en = NULL, intentos = 0, permiso_hash = NULL, permiso_hasta = NULL
      RETURNING expira_en`).bind(nonce, hash, actor, row.id, revision),
    db.prepare(`INSERT INTO umsha_admin_log (actor, action, registration_id)
      SELECT ?, ?, id FROM umsha_admin_records WHERE id = ? AND revision = ?`)
      .bind(actor, renew ? 'RENOVACIÓN DE ENLACE DJ' : 'GENERACIÓN DE ENLACE DJ', row.id, revision)
  ]);
  return issued.results.length ? { token, expira_en: issued.results[0].expira_en, revision } : null;
}

const active = `utilizado_en IS NULL AND expira_en > unixepoch() AND intentos < ${maxFailures}`;

export async function verifyDNI(db, token, dni) {
  const hash = await digest(token);
  const permit = hex(crypto.getRandomValues(new Uint8Array(32)));
  const proof = await digest(permit);
  // El contador pertenece al enlace y se actualiza en el mismo lote que el acceso a los datos.
  const [attempt, access] = await db.batch([
    db.prepare(`UPDATE umsha_dj_enlaces AS e
      SET intentos = intentos + (i.documento <> ?1),
        expira_en = CASE WHEN i.documento <> ?1 AND intentos + 1 >= ${maxFailures} THEN unixepoch() ELSE expira_en END,
        permiso_hash = CASE WHEN i.documento = ?1 THEN ?2 ELSE permiso_hash END,
        permiso_hasta = CASE WHEN i.documento = ?1 THEN unixepoch() + 1800 ELSE permiso_hasta END
      ${participants}
      WHERE e.token_hash = ?3 AND e.inscripcion_id = i.id AND ${active} AND ${eligible}
      RETURNING intentos`).bind(dni, proof, hash),
    db.prepare(`SELECT i.nombres, i.apellidos, i.documento, i.edad, i.celular, i.categoria
      FROM inscripciones i JOIN umsha_dj_enlaces e ON e.inscripcion_id = i.id
      WHERE e.token_hash = ? AND e.permiso_hash = ? AND ${active}`).bind(hash, proof)
  ]);
  if (access.results.length) return { participant: access.results[0], permit };
  if (!attempt.results.length) return null;
  return { remaining: maxFailures - attempt.results[0].intentos };
}

export async function receiveDeclaration(db, token, permit, dj) {
  const hash = await digest(token);
  const proof = await digest(permit);
  const revision = crypto.randomUUID();
  // La revisión aleatoria identifica solo la reserva de este lote. Un segundo envío no la obtiene.
  const [, saved] = await db.batch([
    db.prepare(`UPDATE umsha_admin_records SET revision = ? WHERE id IN (
      SELECT i.id ${participants} JOIN umsha_dj_enlaces e ON e.inscripcion_id = i.id
      WHERE e.token_hash = ? AND e.permiso_hash = ? AND e.permiso_hasta > unixepoch()
        AND ${active} AND ${eligible})`).bind(revision, hash, proof),
    db.prepare(`INSERT INTO declaraciones (inscripcion_id, emergencia_nombre, emergencia_telefono,
        lugar_firma, fecha_firma, version_pdf, aceptada, recibida_en)
      SELECT id, ?, ?, ?, ?, ?, 1, ? FROM umsha_admin_records WHERE revision = ?`)
      .bind(dj.emergencia_nombre, dj.emergencia_telefono, dj.lugar_firma, dj.fecha_firma,
        dj.version_pdf, new Date().toISOString(), revision),
    db.prepare(`UPDATE umsha_dj_enlaces SET utilizado_en = unixepoch(), permiso_hash = NULL, permiso_hasta = NULL
      WHERE token_hash = ? AND inscripcion_id IN (SELECT id FROM umsha_admin_records WHERE revision = ?)`)
      .bind(hash, revision),
    db.prepare(`INSERT INTO umsha_admin_log (actor, action, registration_id)
      SELECT 'Participante', 'RECEPCIÓN DE DJ POR ENLACE', id FROM umsha_admin_records WHERE revision = ?`)
      .bind(revision)
  ]);
  return saved.meta.changes === 1;
}
