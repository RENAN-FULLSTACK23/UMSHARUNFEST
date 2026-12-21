export const voucherIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const secretPattern = /^[0-9a-f]{64}$/;
const encoder = new TextEncoder();
export const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow'
};

export function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: { ...privateHeaders, ...headers } });
}

export function methodNotAllowed(allow) {
  return json({ error: 'Método no permitido.' }, 405, { Allow: allow });
}

export class InvalidBody extends Error {}
export class BodyTooLarge extends InvalidBody {}

export async function readBytes(request, limit) {
  if (Number(request.headers.get('Content-Length')) > limit) throw new BodyTooLarge();
  if (!request.body) throw new InvalidBody();
  const reader = request.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel().catch(() => {});
        throw new BodyTooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (!length) throw new InvalidBody();
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function authorize(request, secret) {
  if (!secretPattern.test(secret || '')) {
    return json({ error: 'La autorización de vouchers aún no está configurada.' }, 503);
  }
  const match = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('Authorization') || '');
  if (match) {
    const challenge = encoder.encode('umsha:voucher-access:v1');
    const signature = await crypto.subtle.sign('HMAC', await hmacKey(match[1]), challenge);
    if (await crypto.subtle.verify('HMAC', await hmacKey(secret), signature, challenge)) return null;
  }
  return json({ error: 'Acceso no autorizado.' }, 401, { 'WWW-Authenticate': 'Bearer realm="UMSHA"' });
}

export function uploadConfigured(env) {
  return Boolean(env.VOUCHERS && env.VISITAS && env.VOUCHER_TURNSTILE_SITE_KEY &&
    env.VOUCHER_TURNSTILE_SECRET && secretPattern.test(env.VOUCHER_ADMIN_TOKEN || '') &&
    secretPattern.test(env.VOUCHER_LINK_TOKEN || '') && env.VOUCHER_ADMIN_TOKEN !== env.VOUCHER_LINK_TOKEN);
}

export function voucherKey(id) {
  return 'payments/' + id;
}

export async function takeUploadSlot(env, ip) {
  const now = Math.floor(Date.now() / 1000);
  const ipSlot = Math.floor(now / 600);
  const daySlot = Math.floor(now / 86400);
  const bytes = await crypto.subtle.sign('HMAC', await hmacKey(env.VOUCHER_ADMIN_TOKEN),
    encoder.encode('umsha:voucher-ip:v1:' + ip));
  const ipKey = 'ip:' + Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
  // Una sola sentencia atómica reserva ambas cuotas o ninguna.
  const quota = await env.VISITAS.prepare(`INSERT INTO umsha_voucher_limits (scope, slot, hits, expires_at)
    SELECT scope, slot, 1, expiry FROM (
      SELECT ?1 AS scope, ?2 AS slot, ?3 AS expiry
      UNION ALL SELECT 'day', ?4, ?5
    )
    WHERE NOT EXISTS (
      SELECT 1 FROM umsha_voucher_limits
      WHERE (scope = ?1 AND slot = ?2 AND hits >= 5)
         OR (scope = 'day' AND slot = ?4 AND hits >= 3000)
    )
    ON CONFLICT(scope) DO UPDATE SET
      hits = CASE WHEN slot = excluded.slot THEN hits + 1 ELSE 1 END,
      slot = excluded.slot, expires_at = excluded.expires_at
    RETURNING scope`).bind(ipKey, ipSlot, (ipSlot + 1) * 600, daySlot, (daySlot + 1) * 86400).all();
  return quota.results.length === 2;
}

export function requireStorage(env) {
  return env.VOUCHERS && env.VISITAS ? null : json({ error: 'El almacenamiento no está configurado.' }, 503);
}
