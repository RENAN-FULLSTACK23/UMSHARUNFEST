import { adultAgeRule, declarationSchema, registrationOrderSchema } from './registration-storage.js';
import { adultPdfVersion, juniorCategory, pdfVersion } from '../../js/registration-rules.js';
import { linkSchema } from './declaration-links.js';

const initialized = new WeakSet();

// Migración aditiva. Las inscripciones anteriores se consideran activas sin insertar filas de control.
export async function migrate(db, junior = false) {
  if (initialized.has(db)) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS umsha_admin_records (
      id TEXT PRIMARY KEY, revision TEXT NOT NULL, deleted_at INTEGER, purging INTEGER NOT NULL DEFAULT 0,
      challenge TEXT, issued_to TEXT, expires INTEGER
    ) WITHOUT ROWID`),
    db.prepare(`CREATE TABLE IF NOT EXISTS umsha_admin_log (
      seq INTEGER PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL,
      registration_id TEXT, created_at INTEGER NOT NULL DEFAULT (unixepoch())
    )`),
    ...declarationSchema(db, junior),
    ...(!junior ? [linkSchema(db)] : []),
    db.prepare('CREATE INDEX IF NOT EXISTS umsha_admin_document ON inscripciones(tipo_documento, documento)'),
    db.prepare('CREATE INDEX IF NOT EXISTS umsha_admin_date ON inscripciones(fecha_registro, id)'),
    ...registrationOrderSchema(db)
  ]);
  initialized.add(db);
}

// D1 ejecuta el lote completo o lo revierte. No se recrea inscripciones ni se tocan sus claves.
export async function enableAge17(db, actor) {
  const rule = await adultAgeRule(db);
  if (rule !== 'migrar') return rule === 'vigente';
  const action = 'CATEGORÍAS LIBRES DESDE LOS 17 AÑOS';
  try {
    await db.batch([
      db.prepare('ALTER TABLE inscripciones RENAME COLUMN edad TO umsha_edad_anterior'),
      db.prepare('ALTER TABLE inscripciones ADD COLUMN edad INTEGER NOT NULL DEFAULT 17 CHECK (edad >= 17)'),
      db.prepare('UPDATE inscripciones SET edad = umsha_edad_anterior'),
      // Si falla la copia o se adelantó otra sesión, el NOT NULL de actor revierte el lote.
      db.prepare(`INSERT INTO umsha_admin_log (actor, action)
        SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM inscripciones WHERE edad IS NOT umsha_edad_anterior)
          AND NOT EXISTS (SELECT 1 FROM umsha_admin_log WHERE action = ?) THEN ? END, ?`)
        .bind(action, actor, action),
      db.prepare('ALTER TABLE inscripciones DROP COLUMN umsha_edad_anterior')
    ]);
  } catch (error) {
    if (await adultAgeRule(db) !== 'vigente') throw error;
  }
  return true;
}

const source = 'FROM inscripciones i LEFT JOIN umsha_admin_records a ON a.id = i.id';
// Numerar antes de filtrar y paginar. El número original queda intacto para el recibo y el historial.
const numbered = `FROM (
  SELECT i.*, o.numero_orden AS numero_original,
    CASE WHEN a.deleted_at IS NULL THEN
      ROW_NUMBER() OVER (PARTITION BY a.deleted_at IS NULL ORDER BY o.numero_orden)
    ELSE o.numero_orden END AS numero_orden,
    COALESCE(a.revision, '0') AS revision, a.deleted_at, COALESCE(a.purging, 0) AS purging
  ${source} JOIN umsha_inscripcion_orden o ON o.inscripcion_id = i.id
) i`;
const columns = `i.id, i.numero_orden, i.numero_original, i.nombres, i.apellidos, i.tipo_documento, i.documento, i.edad, i.ciudad,
  i.celular, i.categoria, i.team, i.distancia, i.monto_centimos, i.metodo_pago, i.estado,
  i.consentimiento, i.fecha_registro, i.revision, i.deleted_at, i.purging`;

export function findRegistration(db, id, withOrder = true) {
  // Consultar el voucher o modificar una fila solo requiere una búsqueda por ID.
  if (!withOrder) {
    return db.prepare(`SELECT i.id, i.tipo_documento, i.categoria, i.estado, i.voucher_key,
      COALESCE(a.revision, '0') AS revision, a.deleted_at, COALESCE(a.purging, 0) AS purging
      ${source} WHERE i.id = ?`).bind(id).first();
  }
  return db.prepare(`SELECT ${columns}, i.voucher_key ${numbered} WHERE i.id = ?`).bind(id).first();
}

const djFilters = {
  sin: 'd.inscripcion_id IS NULL',
  vigente: 'd.inscripcion_id IS NULL AND e.expira_en > unixepoch()',
  vencido: 'd.inscripcion_id IS NULL AND e.expira_en <= unixepoch()',
  pendientes: 'd.inscripcion_id IS NOT NULL AND p.inscripcion_id IS NULL',
  aprobadas: 'p.inscripcion_id IS NOT NULL'
};

export function validDJFilter(value) {
  return Object.hasOwn(djFilters, value);
}

function filtered({ trash, query, status, category, junior, dj }) {
  const conditions = [trash ? 'i.deleted_at IS NOT NULL' : 'i.deleted_at IS NULL'];
  const args = [];
  if (/^#\d+$/.test(query)) {
    conditions.push('i.numero_orden = ?');
    args.push(Number(query.slice(1)));
  } else if (query) {
    conditions.push(`instr(lower(i.nombres || ' ' || i.apellidos || ' ' || i.documento || ' ' ||
      i.ciudad || ' ' || COALESCE(i.team, '') || ' ' || i.celular || ' ' || i.id), lower(?)) > 0`);
    args.push(query);
  }
  if (status) {
    conditions.push('i.estado = ?');
    args.push(status);
  }
  if (category) {
    conditions.push('i.categoria = ?');
    args.push(category);
  }
  if (dj) conditions.push(djFilters[dj]);
  const joins = ` LEFT JOIN declaraciones d ON d.inscripcion_id = i.id AND d.aceptada = 1
    LEFT JOIN umsha_dj_aprobaciones p ON p.inscripcion_id = d.inscripcion_id` +
    (junior ? '' : ' LEFT JOIN umsha_dj_enlaces e ON e.inscripcion_id = i.id AND e.utilizado_en IS NULL');
  return { sql: numbered + joins + ' WHERE ' + conditions.join(' AND '), args };
}

const summary = `SELECT COUNT(*) AS total,
  COUNT(CASE WHEN i.categoria = 'MUJERES LIBRE' THEN 1 END) AS mujeres,
  COUNT(CASE WHEN i.categoria = 'VARONES LIBRE' THEN 1 END) AS varones,
  COUNT(CASE WHEN i.estado = 'PENDIENTE' THEN 1 END) AS pendientes,
  COUNT(CASE WHEN i.estado = 'OBSERVADO' THEN 1 END) AS observados,
  COUNT(CASE WHEN i.estado = 'CONFIRMADO' THEN 1 END) AS confirmados,
  COALESCE(SUM(CASE WHEN i.estado = 'CONFIRMADO' THEN i.monto_centimos ELSE 0 END), 0) AS recaudacion
  ${source} WHERE a.deleted_at IS NULL`;

export async function list(db, filters) {
  const pageSize = 20;
  const offset = (filters.page - 1) * pageSize;
  const { sql, args } = filtered(filters);
  const [stats, count, rows] = await db.batch([
    db.prepare(summary),
    filters.history
      ? db.prepare('SELECT COUNT(*) AS total FROM umsha_admin_log')
      : db.prepare('SELECT COUNT(*) AS total ' + sql).bind(...args),
    filters.history
      ? db.prepare(`SELECT l.*, o.numero_orden FROM umsha_admin_log l
          LEFT JOIN umsha_inscripcion_orden o ON o.inscripcion_id = l.registration_id
          ORDER BY l.seq DESC LIMIT ? OFFSET ?`).bind(pageSize, offset)
      : db.prepare(`SELECT ${columns}, i.voucher_key IS NOT NULL AND i.voucher_key <> '' AS hasVoucher,
          d.inscripcion_id IS NOT NULL AS hasDeclaration, p.inscripcion_id IS NOT NULL AS djApproved
          ${filters.junior ? '' : `, e.expira_en AS linkExpires, e.expira_en > unixepoch() AS linkActive,
            e.intentos AS linkFailures`}
          ${sql} ORDER BY i.numero_orden ${filters.trash ? 'DESC' : 'ASC'} LIMIT ? OFFSET ?`).bind(...args, pageSize, offset)
  ]);
  return { stats: stats.results[0], total: count.results[0].total, rows: rows.results, pageSize };
}

export function logAction(db, actor, action, id = null) {
  return db.prepare('INSERT INTO umsha_admin_log (actor, action, registration_id) VALUES (?, ?, ?)')
    .bind(actor, action, id).run();
}

export async function exportRows(db, filters) {
  const { sql, args } = filtered({ ...filters, trash: false });
  const result = await db.prepare(`SELECT ${columns} ${sql} ORDER BY i.numero_orden`).bind(...args).all();
  return result.results;
}

// Una revisión nueva solo se reserva si el registro sigue en el estado leído por el operador.
export async function change(db, row, actor, action, data = null, challenge = null) {
  const revision = crypto.randomUUID();
  const deleted = action === 'RESTAURAR' ? null : row.deleted_at ?? Math.floor(Date.now() / 1000);
  const purge = action === 'INICIAR BORRADO';
  const args = [revision, data ? null : deleted, Number(purge), row.id, row.revision];
  let condition = '';
  const paymentOnly = data && Object.hasOwn(data, 'estado') && !Object.hasOwn(data, 'documento');
  if (data?.aprobada_en) {
    // Reservar la revisión solo si la DJ que se revisó sigue pendiente y activa.
    condition = ` AND a.deleted_at IS NULL AND COALESCE(a.purging, 0) = 0
      AND EXISTS (SELECT 1 FROM declaraciones d
        WHERE d.inscripcion_id = i.id AND d.aceptada = 1 AND d.version_pdf = ?)
      AND NOT EXISTS (SELECT 1 FROM umsha_dj_aprobaciones p WHERE p.inscripcion_id = i.id)`;
    args.push(row.categoria === juniorCategory ? pdfVersion : adultPdfVersion);
  } else if (data && !paymentOnly) {
    condition = ` AND NOT EXISTS (SELECT 1 FROM inscripciones WHERE tipo_documento = 'DNI'
      AND documento = ? AND id <> i.id)`;
    // Los campos impresos en una declaración aceptada no pueden cambiar al editar la ficha.
    condition += ` AND (NOT EXISTS (SELECT 1 FROM declaraciones WHERE inscripcion_id = i.id)
      OR (i.nombres = ? AND i.apellidos = ? AND i.documento = ?
        AND i.edad = ? AND i.celular = ? AND i.categoria = ?))`;
    args.push(data.documento, data.nombres, data.apellidos, data.documento, data.edad, data.celular, data.categoria);
  }
  if (purge) {
    condition = ' AND a.challenge = ? AND a.issued_to = ? AND a.expires > unixepoch() AND i.voucher_key IS ?';
    args.push(challenge.token, challenge.session, row.voucher_key);
  }
  const operations = [
    db.prepare(`INSERT INTO umsha_admin_records (id, revision, deleted_at, purging)
      SELECT i.id, ?, ?, ? ${source}
      WHERE i.id = ? AND COALESCE(a.revision, '0') = ? ${condition}
      ON CONFLICT(id) DO UPDATE SET revision = excluded.revision, deleted_at = excluded.deleted_at,
        purging = excluded.purging, challenge = NULL, issued_to = NULL, expires = NULL`).bind(...args)
  ];
  // Revocar antes de cambiar datos impresos o enviar a papelera. Restaurar no reactiva el enlace.
  if (row.categoria !== juniorCategory && (action === 'A PAPELERA' || data && !paymentOnly && !data.aprobada_en)) {
    const same = action === 'A PAPELERA' ? [] :
      [data.nombres, data.apellidos, data.documento, data.edad, data.celular, data.categoria];
    operations.push(db.prepare(`DELETE FROM umsha_dj_enlaces WHERE inscripcion_id = ? AND utilizado_en IS NULL
      AND EXISTS (SELECT 1 FROM umsha_admin_records WHERE id = inscripcion_id AND revision = ?)
      ${same.length ? `AND NOT EXISTS (SELECT 1 FROM inscripciones WHERE id = inscripcion_id
        AND nombres = ? AND apellidos = ? AND documento = ? AND edad = ? AND celular = ? AND categoria = ?)` : ''}`)
      .bind(row.id, revision, ...same));
  }
  if (data?.aprobada_en) {
    operations.push(db.prepare(`INSERT INTO umsha_dj_aprobaciones (inscripcion_id, aprobada_en, actor)
      SELECT id, ?, ? FROM umsha_admin_records WHERE id = ? AND revision = ?`)
      .bind(data.aprobada_en, actor, row.id, revision));
  } else if (paymentOnly) {
    operations.push(db.prepare(`UPDATE inscripciones SET estado = ?
      WHERE id = ? AND EXISTS (SELECT 1 FROM umsha_admin_records WHERE id = inscripciones.id AND revision = ?)`)
      .bind(data.estado, row.id, revision));
  } else if (data) {
    operations.push(db.prepare(`UPDATE inscripciones SET nombres = ?, apellidos = ?, documento = ?,
      edad = ?, ciudad = ?, celular = ?, categoria = ?, team = ?, estado = ?
      WHERE id = ? AND EXISTS (SELECT 1 FROM umsha_admin_records WHERE id = inscripciones.id AND revision = ?)`)
      .bind(data.nombres, data.apellidos, data.documento, data.edad, data.ciudad, data.celular,
        data.categoria, data.team, data.estado, row.id, revision));
  }
  operations.push(db.prepare(`INSERT INTO umsha_admin_log (actor, action, registration_id)
    SELECT ?, ?, id FROM umsha_admin_records WHERE id = ? AND revision = ?`)
    .bind(actor, action, row.id, revision));
  const [reserved] = await db.batch(operations);
  return reserved.meta.changes === 1 ? revision : null;
}

export async function preparePurge(db, row, session) {
  const token = crypto.randomUUID();
  const result = await db.prepare(`UPDATE umsha_admin_records SET challenge = ?, issued_to = ?, expires = unixepoch() + 120
    WHERE id = ? AND revision = ? AND deleted_at IS NOT NULL`).bind(token, session, row.id, row.revision).run();
  return result.meta.changes === 1 ? token : null;
}

export async function finishPurge(db, row, revision, actor) {
  const [deleted] = await db.batch([
    db.prepare(`DELETE FROM inscripciones WHERE id = ?1 AND voucher_key IS ?2
      AND EXISTS (SELECT 1 FROM umsha_admin_records WHERE id = ?1 AND revision = ?3 AND purging = 1)`)
      .bind(row.id, row.voucher_key, revision),
    db.prepare(`INSERT INTO umsha_admin_log (actor, action, registration_id)
      SELECT ?, 'BORRADO DEFINITIVO', id FROM umsha_admin_records WHERE id = ? AND revision = ?
      AND NOT EXISTS (SELECT 1 FROM inscripciones WHERE id = umsha_admin_records.id)`).bind(actor, row.id, revision),
    db.prepare(`DELETE FROM umsha_admin_records WHERE id = ? AND revision = ?
      AND NOT EXISTS (SELECT 1 FROM inscripciones WHERE id = umsha_admin_records.id)`).bind(row.id, revision)
  ]);
  return deleted.meta.changes === 1;
}

export async function ownedVoucher(env, row, download = false) {
  const key = row.voucher_key;
  if (!key) return null;
  const extension = key.split('.').pop();
  if (!['jpg', 'png', 'webp'].includes(extension) || key !== 'inscripciones/' + row.id + '.' + extension) return false;
  const shared = await env.INSCRIPCIONES.prepare('SELECT 1 FROM inscripciones WHERE voucher_key = ? AND id <> ? LIMIT 1')
    .bind(key, row.id).first();
  if (shared) return false;
  const object = download ? await env.VOUCHERS.get(key) : await env.VOUCHERS.head(key);
  if (!object) return null;
  return object.customMetadata?.registrationId === row.id ? object : false;
}

export async function removeVoucher(env, row) {
  const object = await ownedVoucher(env, row);
  if (object === false) return false;
  if (object) await env.VOUCHERS.delete(row.voucher_key);
  return true;
}
