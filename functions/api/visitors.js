// Cloudflare Pages Function. El enlace D1 de producción debe llamarse VISITAS.
const visitorId = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const noCache = { 'Cache-Control': 'no-store' };
const limaClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/Lima', hourCycle: 'h23',
  hour: '2-digit', minute: '2-digit', second: '2-digit'
});
let initialized = false;

function midnightInLima(now) {
  const [hours, minutes, seconds] = limaClock.format(now * 1000).split(':').map(Number);
  return now - (hours * 3600 + minutes * 60 + seconds);
}

async function ensureTable(db) {
  if (initialized) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS umsha_visitors (
      id TEXT PRIMARY KEY,
      last_seen INTEGER NOT NULL
    ) WITHOUT ROWID`),
    db.prepare('CREATE INDEX IF NOT EXISTS umsha_last_seen ON umsha_visitors(last_seen)'),
    db.prepare(`CREATE TABLE IF NOT EXISTS umsha_counts (
      day_start INTEGER PRIMARY KEY,
      visits INTEGER NOT NULL
    )`)
  ]);
  initialized = true;
}

function error(status, message) {
  return Response.json({ error: message }, { status, headers: noCache });
}

export async function onRequest({ request, env }) {
  const { method, headers } = request;
  if (method !== 'GET' && method !== 'POST') {
    return new Response(null, { status: 405, headers: { ...noCache, Allow: 'GET, POST' } });
  }
  const db = env.VISITAS;
  if (!db) return error(503, 'Falta vincular D1 como VISITAS.');

  let id;
  if (method === 'POST') {
    if (headers.get('Origin') !== new URL(request.url).origin) return error(403, 'Origen no permitido.');
    if (headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
      return error(415, 'Se requiere JSON.');
    }
    if (Number(headers.get('Content-Length')) > 256) return error(413, 'Solicitud demasiado grande.');
    const body = await request.json().catch(() => null);
    if (typeof body?.id !== 'string' || !visitorId.test(body.id)) return error(400, 'Identificador inválido.');
    id = body.id.toLowerCase();
  }

  try {
    await ensureTable(db);
    const now = Math.floor(Date.now() / 1000);
    const midnight = midnightInLima(now);
    if (method === 'POST') {
      // D1 ejecuta el lote como una transacción. Antes de actualizar la actividad,
      // sumar solo la primera visita del día a las filas de hoy y del acumulado (0).
      await db.batch([
        db.prepare(`INSERT INTO umsha_counts (day_start, visits)
          SELECT day_start, 1 FROM (SELECT 0 AS day_start UNION ALL SELECT ?)
          WHERE NOT EXISTS (
            SELECT 1 FROM umsha_visitors WHERE id = ? AND last_seen >= ?
          )
          ON CONFLICT(day_start) DO UPDATE SET visits = visits + 1`).bind(midnight, id, midnight),
        db.prepare(`INSERT INTO umsha_visitors (id, last_seen) VALUES (?, ?)
          ON CONFLICT(id) DO UPDATE SET last_seen = excluded.last_seen
          WHERE excluded.last_seen > last_seen
            AND (last_seen < ? OR excluded.last_seen - last_seen >= 15)`).bind(id, now, midnight)
      ]);
      return new Response(null, { status: 204, headers: noCache });
    }

    const stats = await db.prepare(`SELECT
      (SELECT COUNT(*) FROM umsha_visitors WHERE last_seen > ?) AS online,
      COALESCE((SELECT visits FROM umsha_counts WHERE day_start = ?), 0) AS today,
      COALESCE((SELECT visits FROM umsha_counts WHERE day_start = 0), 0) AS total
    `).bind(now - 60, midnight).first();
    return Response.json(stats, { headers: noCache });
  } catch (err) {
    console.error('Error de D1 en el contador de visitas', err.message);
    return error(503, 'Contador temporalmente no disponible.');
  }
}
