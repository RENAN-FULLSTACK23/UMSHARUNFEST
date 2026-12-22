const ready = new WeakMap();
const uploadTimeoutSeconds = 15 * 60;

// En Pages, DJ_MENORES es el vínculo D1 a umsha-dj-menores-2027.
// Los mensajes de configuración solo se muestran en el panel autenticado.
export async function registrationDatabase(env, junior) {
  if (!junior) {
    if (env.INSCRIPCIONES && env.INSCRIPCIONES === env.DJ_MENORES) {
      return { code: 'BASE_COMPARTIDA', error: 'Configura INSCRIPCIONES y DJ_MENORES en bases diferentes.' };
    }
    return { db: env.INSCRIPCIONES };
  }
  const db = env.DJ_MENORES;
  if (!db) {
    return {
      code: 'SIN_VINCULO',
      error: 'Este despliegue no recibe DJ_MENORES. Verifica la vinculación D1 a umsha-dj-menores-2027 en el entorno actual y vuelve a desplegar.'
    };
  }
  if (typeof db.prepare !== 'function' || typeof db.batch !== 'function') {
    return {
      code: 'TIPO_INCORRECTO',
      error: 'Configura DJ_MENORES como vinculación de base D1 a umsha-dj-menores-2027. Una variable de texto no permite consultar la base.'
    };
  }
  if (db === env.INSCRIPCIONES) {
    return {
      code: 'BASE_COMPARTIDA',
      error: 'DJ_MENORES y INSCRIPCIONES comparten la misma conexión. Vincula DJ_MENORES a umsha-dj-menores-2027 y vuelve a desplegar.'
    };
  }
  try {
    // Validar las dos tablas antes de crear auxiliares o subir un voucher. No leer datos de participantes.
    await db.prepare(`SELECT i.id, i.nombres, i.apellidos, i.tipo_documento, i.documento, i.edad, i.ciudad,
        i.celular, i.categoria, i.team, i.distancia, i.monto_centimos, i.metodo_pago, i.voucher_key,
        i.estado, i.consentimiento, i.fecha_registro, d.inscripcion_id, d.tutor_nombre, d.tutor_dni,
        d.tutor_vinculo, d.tutor_celular, d.emergencia_nombre, d.emergencia_telefono, d.lugar_firma,
        d.fecha_firma, d.version_pdf, d.aceptada, d.recibida_en
      FROM inscripciones i JOIN declaraciones d ON d.inscripcion_id = i.id LIMIT 0`).all();
  } catch {
    return {
      code: 'CONSULTA_FALLIDA',
      error: 'DJ_MENORES está vinculado, pero no se pudo consultar el esquema. Revisa la conexión a umsha-dj-menores-2027 y las tablas inscripciones y declaraciones.'
    };
  }
  return { db };
}

// Solo proponer el cambio para la restricción de edad de la tabla original de adultos.
export async function adultAgeRule(db) {
  const sql = await db.prepare("SELECT sql FROM sqlite_schema WHERE type = 'table' AND name = 'inscripciones'").first('sql');
  if (!sql) throw new Error('No se encontró la tabla de inscripciones.');
  const normalized = sql.toLowerCase().replace(/[\s"`\[\]]/g, '');
  if (normalized.includes('edadintegernotnullcheck(edad>=18)')) return 'migrar';
  if (/edad(?:>=18\b|>17\b|between18and)/.test(normalized)) return 'revisar';
  return 'vigente';
}

// Ambas D1 usan los mismos nombres para consultar y aprobar. Solo la de menores pide tutor.
export function declarationSchema(db, junior) {
  const statements = [];
  if (!junior) {
    statements.push(db.prepare(`CREATE TABLE IF NOT EXISTS declaraciones (
      inscripcion_id TEXT PRIMARY KEY REFERENCES inscripciones(id) ON DELETE CASCADE,
      emergencia_nombre TEXT NOT NULL, emergencia_telefono TEXT NOT NULL,
      lugar_firma TEXT NOT NULL, fecha_firma TEXT NOT NULL, version_pdf TEXT NOT NULL,
      aceptada INTEGER NOT NULL CHECK (aceptada = 1), recibida_en TEXT NOT NULL
    ) WITHOUT ROWID`));
  }
  statements.push(db.prepare(`CREATE TABLE IF NOT EXISTS umsha_dj_aprobaciones (
    inscripcion_id TEXT PRIMARY KEY REFERENCES declaraciones(inscripcion_id) ON DELETE CASCADE,
    aprobada_en INTEGER NOT NULL, actor TEXT NOT NULL
  ) WITHOUT ROWID`));
  return statements;
}

// Ejecutar el lote completo antes de la primera consulta del panel o de la primera inscripción.
// El correlativo se conserva junto al UUID para identificar también las acciones del historial.
export function registrationOrderSchema(db) {
  return [
    db.prepare(`CREATE TABLE IF NOT EXISTS umsha_inscripcion_orden (
      numero_orden INTEGER PRIMARY KEY AUTOINCREMENT,
      inscripcion_id TEXT NOT NULL UNIQUE
    )`),
    // Numerar todos los registros previos una sola vez. LIMIT 0 evita recorrerlos en cada arranque.
    db.prepare(`INSERT INTO umsha_inscripcion_orden (inscripcion_id)
      SELECT id FROM inscripciones ORDER BY fecha_registro, id
      LIMIT CASE WHEN EXISTS (SELECT 1 FROM umsha_inscripcion_orden) THEN 0 ELSE -1 END`),
    db.prepare(`CREATE TRIGGER IF NOT EXISTS umsha_asignar_orden AFTER INSERT ON inscripciones
      BEGIN
        INSERT INTO umsha_inscripcion_orden (inscripcion_id) VALUES (NEW.id);
      END`)
  ];
}

export function prepareRegistrationStorage(db, junior) {
  if (!ready.has(db)) {
    ready.set(db, db.batch([
      ...registrationOrderSchema(db),
      ...declarationSchema(db, junior),
      db.prepare(`CREATE TABLE IF NOT EXISTS umsha_inscripcion_limits (
        scope TEXT PRIMARY KEY,
        slot INTEGER NOT NULL,
        hits INTEGER NOT NULL
      ) WITHOUT ROWID`),
      db.prepare(`CREATE TABLE IF NOT EXISTS umsha_inscripcion_uploads (
        voucher_key TEXT PRIMARY KEY,
        id TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      ) WITHOUT ROWID`),
      db.prepare('CREATE INDEX IF NOT EXISTS umsha_inscripcion_upload_expiry ON umsha_inscripcion_uploads(expires_at)')
    ]).catch(error => {
      ready.delete(db);
      throw error;
    }));
  }
  return ready.get(db);
}

export async function takeRegistrationSlot(db, ip) {
  const now = Math.floor(Date.now() / 1000);
  const window = Math.floor(now / 600);
  const day = Math.floor(now / 86400);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(day + ':' + ip));
  // Contadores por grupos acotados de conexiones, sin guardar direcciones IP.
  const scope = 'client:' + new DataView(digest).getUint16(0);
  const quota = await db.prepare(`INSERT INTO umsha_inscripcion_limits (scope, slot, hits)
    SELECT scope, slot, 1 FROM (
      SELECT ?1 AS scope, ?2 AS slot UNION ALL SELECT 'global', ?3
    )
    WHERE NOT EXISTS (
      SELECT 1 FROM umsha_inscripcion_limits
      WHERE (scope = ?1 AND slot = ?2 AND hits >= 12)
         OR (scope = 'global' AND slot = ?3 AND hits >= 3000)
    )
    ON CONFLICT(scope) DO UPDATE SET
      hits = CASE WHEN slot = excluded.slot THEN hits + 1 ELSE 1 END,
      slot = excluded.slot
    WHERE slot <= excluded.slot
    RETURNING scope`).bind(scope, window, day).all();
  return quota.results.length === 2;
}

const registrationLookup = `SELECT i.id, i.voucher_key, o.numero_orden FROM inscripciones i
  JOIN umsha_inscripcion_orden o ON o.inscripcion_id = i.id`;

async function confirmedRetry(bucket, previous, proof) {
  if (!proof || !previous.voucher_key) return null;
  const object = await bucket.head(previous.voucher_key);
  const metadata = object?.customMetadata;
  return metadata?.registrationId === previous.id && metadata.submissionProof === proof ? previous : null;
}

async function deleteStagedVoucher(db, bucket, { id, voucher_key: key }) {
  const object = await bucket.head(key);
  if (object?.customMetadata?.registrationId === id) await bucket.delete(key);
  await db.prepare('DELETE FROM umsha_inscripcion_uploads WHERE voucher_key = ? AND id = ?')
    .bind(key, id).run();
}

export async function cleanExpiredRegistrationUploads(db, bucket) {
  try {
    const { results } = await db.prepare(`SELECT id, voucher_key FROM umsha_inscripcion_uploads
      WHERE expires_at <= unixepoch() ORDER BY expires_at LIMIT 4`).all();
    // Un voucher vencido ya no puede incorporarse a una inscripción.
    for (const upload of results) {
      await deleteStagedVoucher(db, bucket, upload).catch(() => {
        console.error('No se pudo limpiar una carga vencida de inscripción.');
      });
    }
  } catch {
    console.error('No se pudo revisar la limpieza de vouchers de inscripción.');
  }
}

export async function storeRegistration(db, bucket, data, bytes, type, proof, actor = null) {
  const lookup = db.prepare(registrationLookup + ' WHERE i.tipo_documento = ? AND i.documento = ? LIMIT 1')
    .bind(data.tipo_documento, data.documento);
  const previous = await lookup.first();
  if (previous) return confirmedRetry(bucket, previous, proof);

  const id = crypto.randomUUID();
  const key = 'inscripciones/' + id + '.' + type.extension;
  const receipt = db.prepare(registrationLookup + ' WHERE i.id = ? AND i.voucher_key = ?').bind(id, key);
  await db.prepare(`INSERT INTO umsha_inscripcion_uploads (voucher_key, id, expires_at)
    VALUES (?, ?, unixepoch() + ?)`).bind(key, id, uploadTimeoutSeconds).run();

  const stored = await bucket.put(key, bytes, {
    onlyIf: { etagDoesNotMatch: '*' },
    httpMetadata: { contentType: type.mime },
    customMetadata: proof ? { registrationId: id, submissionProof: proof } : { registrationId: id }
  });
  if (!stored) throw new Error('No se pudo guardar el voucher.');

  try {
    // La escritura y el retiro de la carga pendiente se confirman en la misma transacción.
    const statements = [
      db.prepare(`INSERT INTO inscripciones (
        id, nombres, apellidos, tipo_documento, documento, edad, ciudad, celular,
        categoria, team, distancia, monto_centimos, metodo_pago, voucher_key,
        estado, consentimiento, fecha_registro
      )
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, 'PENDIENTE', 1, ?15
      FROM umsha_inscripcion_uploads
      WHERE voucher_key = ?14 AND id = ?1 AND expires_at > unixepoch()
        AND NOT EXISTS (SELECT 1 FROM inscripciones WHERE tipo_documento = ?4 AND documento = ?5)`)
        .bind(id, data.nombres, data.apellidos, data.tipo_documento, data.documento, data.edad,
          data.ciudad, data.celular, data.categoria, data.team, data.distancia, data.monto_centimos,
          data.metodo_pago, key, new Date().toISOString()),
      db.prepare(`DELETE FROM umsha_inscripcion_uploads WHERE voucher_key = ?1 AND id = ?2
        AND EXISTS (SELECT 1 FROM inscripciones WHERE id = ?2 AND voucher_key = ?1)`)
        .bind(key, id),
      receipt
    ];
    if (actor) {
      statements.push(db.prepare(`INSERT INTO umsha_admin_log (actor, action, registration_id)
        SELECT ?, 'ALTA MANUAL', id FROM inscripciones WHERE id = ? AND voucher_key = ?`)
        .bind(actor, id, key));
    }
    if (data.dj) {
      const dj = data.dj;
      // La declaración, la inscripción y la confirmación de la carga comparten la misma transacción D1.
      const tutor = dj.tutor_dni ? [dj.tutor_nombre, dj.tutor_dni, dj.tutor_vinculo, dj.tutor_celular] : [];
      statements.push(db.prepare(`INSERT INTO declaraciones (
        inscripcion_id, ${tutor.length ? 'tutor_nombre, tutor_dni, tutor_vinculo, tutor_celular,' : ''}
        emergencia_nombre, emergencia_telefono, lugar_firma, fecha_firma, version_pdf, aceptada, recibida_en
      ) SELECT id, ${tutor.length ? '?, ?, ?, ?,' : ''} ?, ?, ?, ?, ?, 1, fecha_registro
        FROM inscripciones WHERE id = ? AND voucher_key = ?`)
        .bind(...tutor, dj.emergencia_nombre, dj.emergencia_telefono, dj.lugar_firma, dj.fecha_firma,
          dj.version_pdf, id, key));
    }
    const [, , confirmation] = await db.batch(statements);
    if (confirmation.results.length) return confirmation.results[0];
  } catch {
    // Ante una respuesta incierta de D1, la carga pendiente decide si se puede borrar el objeto.
  }

  try {
    const expired = await db.prepare(`UPDATE umsha_inscripcion_uploads SET expires_at = 0
      WHERE voucher_key = ? AND id = ?`).bind(key, id).run();
    if (expired.meta.changes === 1) await deleteStagedVoucher(db, bucket, { id, voucher_key: key });
  } catch {
    // La carga queda identificada para reintentar la limpieza.
    console.error('No se pudo limpiar un voucher de inscripción tras un fallo.');
  }

  const confirmed = await receipt.first();
  if (confirmed) return confirmed;
  const concurrent = await lookup.first();
  if (concurrent) return confirmedRetry(bucket, concurrent, proof);
  throw new Error('No se pudo confirmar la inscripción.');
}
