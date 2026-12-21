const cookieName = '__Host-umsha-admin';
const lifetime = 60 * 60;
const tokenPattern = /^[a-f0-9]{64}$/;
const encoder = new TextEncoder();

function hex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function adminConfigured(env) {
  return Boolean(env.INSCRIPCIONES && tokenPattern.test(env.ADMIN_ACCESS_KEY || '') &&
    env.ADMIN_ACCESS_KEY !== env.VOUCHER_ADMIN_TOKEN && env.ADMIN_ACCESS_KEY !== env.VOUCHER_LINK_TOKEN);
}

export function sameOrigin(request) {
  const url = new URL(request.url);
  return url.protocol === 'https:' && request.headers.get('Origin') === url.origin;
}

async function sessionId(token, secret) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode('umsha:admin-session:' + token))));
}

function cookie(value, seconds) {
  return `${cookieName}=${value}; Max-Age=${seconds}; Path=/; Secure; HttpOnly; SameSite=Strict`;
}

export async function takeLoginAttempt(db, ip) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS umsha_admin_attempts (
    scope INTEGER PRIMARY KEY, slot INTEGER NOT NULL, hits INTEGER NOT NULL
  )`).run();
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(ip));
  const scope = new DataView(digest).getUint16(0);
  const slot = Math.floor(Date.now() / 600_000);
  const result = await db.prepare(`INSERT INTO umsha_admin_attempts (scope, slot, hits) VALUES (?1, ?2, 1)
    ON CONFLICT(scope) DO UPDATE SET slot = excluded.slot,
      hits = CASE WHEN slot = excluded.slot THEN hits + 1 ELSE 1 END
    WHERE slot < excluded.slot OR (slot = excluded.slot AND hits < 8)`).bind(scope, slot).run();
  return result.meta.changes === 1;
}

async function requestSessionId(request, env) {
  const token = request.headers.get('Cookie')?.split(';').map(value => value.trim())
    .find(value => value.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  return tokenPattern.test(token || '') ? sessionId(token, env.ADMIN_ACCESS_KEY) : null;
}

export async function createAdminSession(request, env) {
  const db = env.INSCRIPCIONES;
  const old = await requestSessionId(request, env);
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const id = await sessionId(token, env.ADMIN_ACCESS_KEY);
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS umsha_admin_sessions (id TEXT PRIMARY KEY, expires INTEGER NOT NULL) WITHOUT ROWID'),
    db.prepare('DELETE FROM umsha_admin_sessions WHERE expires <= unixepoch() OR id = ?').bind(old),
    db.prepare('INSERT INTO umsha_admin_sessions (id, expires) VALUES (?, unixepoch() + ?)').bind(id, lifetime)
  ]);
  return cookie(token, lifetime);
}

export async function getAdminSession(request, env) {
  if (!adminConfigured(env) || new URL(request.url).protocol !== 'https:') return null;
  const id = await requestSessionId(request, env);
  if (!id) return null;
  return env.INSCRIPCIONES.prepare('SELECT id FROM umsha_admin_sessions WHERE id = ? AND expires > unixepoch()').bind(id).first('id');
}

export async function endAdminSession(id, env) {
  await env.INSCRIPCIONES.prepare('DELETE FROM umsha_admin_sessions WHERE id = ?').bind(id).run();
  return cookie('', 0);
}
