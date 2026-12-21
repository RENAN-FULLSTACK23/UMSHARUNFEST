import { authorize, InvalidBody, json, methodNotAllowed, readBytes, requireStorage, voucherIdPattern, voucherKey } from '../_lib/vouchers.js';

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return methodNotAllowed('POST');
  if (env.VOUCHER_LINK_TOKEN === env.VOUCHER_ADMIN_TOKEN) return json({ error: 'Configura credenciales independientes.' }, 503);
  const rejected = await authorize(request, env.VOUCHER_LINK_TOKEN);
  if (rejected) return rejected;
  const unavailable = requireStorage(env);
  if (unavailable) return unavailable;
  if (request.headers.get('Content-Type') !== 'application/json') return json({ error: 'Se requiere JSON.' }, 415);
  try {
    const bytes = await readBytes(request, 1024);
    const { voucherId, registrationId } = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) || {};
    if (typeof voucherId !== 'string' || !voucherIdPattern.test(voucherId) ||
        typeof registrationId !== 'string' || !/^[A-Za-z0-9_-]{1,240}$/.test(registrationId)) {
      return json({ error: 'Identificadores inválidos.' }, 400);
    }
    if (!(await env.VOUCHERS.head(voucherKey(voucherId)))) return json({ error: 'El voucher no existe.' }, 404);
    const linked = await env.VISITAS.prepare(`INSERT INTO umsha_voucher_links (voucher_id, registration_id, linked_at)
      VALUES (?, ?, ?)
      ON CONFLICT DO NOTHING
      RETURNING voucher_id`).bind(voucherId, registrationId, new Date().toISOString()).first();
    if (linked) return json({ linked: true }, 201);
    const existing = await env.VISITAS.prepare('SELECT registration_id FROM umsha_voucher_links WHERE voucher_id = ?')
      .bind(voucherId).first('registration_id');
    if (existing === registrationId) return json({ linked: true });
    return json({ error: 'El voucher o la inscripción ya tiene otro vínculo.' }, 409);
  } catch (error) {
    if (error instanceof InvalidBody || error instanceof SyntaxError || error instanceof TypeError) return json({ error: 'Solicitud inválida.' }, 400);
    return json({ error: 'No se pudo vincular la inscripción.' }, 503);
  }
}
