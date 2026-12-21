import { authorize, json, methodNotAllowed, privateHeaders, requireStorage, voucherIdPattern, voucherKey } from '../_lib/vouchers.js';

const downloadTypes = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export async function onRequest({ request, env }) {
  if (request.method !== 'GET') return methodNotAllowed('GET');
  const rejected = await authorize(request, env.VOUCHER_ADMIN_TOKEN);
  if (rejected) return rejected;
  const unavailable = requireStorage(env);
  if (unavailable) return unavailable;
  const params = new URL(request.url).searchParams;
  try {
    let id = params.get('id');
    const registrationId = params.get('registration');
    if (registrationId && !id) {
      if (!/^[A-Za-z0-9_-]{1,240}$/.test(registrationId)) return json({ error: 'Inscripción inválida.' }, 400);
      id = await env.VISITAS.prepare('SELECT voucher_id FROM umsha_voucher_links WHERE registration_id = ?')
        .bind(registrationId).first('voucher_id');
      if (!id) return json({ error: 'Inscripción sin voucher vinculado.' }, 404);
    }
    if (!voucherIdPattern.test(id || '')) return json({ error: 'Indica el código de voucher o el ID de inscripción.' }, 400);
    if (params.get('download') === '1') {
      const object = await env.VOUCHERS.get(voucherKey(id));
      if (!object) return json({ error: 'Voucher no encontrado.' }, 404);
      const mime = object.httpMetadata?.contentType;
      const extension = downloadTypes[mime];
      if (!extension) return json({ error: 'Tipo almacenado no permitido.' }, 415);
      return new Response(object.body, { headers: {
        ...privateHeaders,
        'Content-Type': mime,
        'Content-Disposition': `attachment; filename="voucher-${id}.${extension}"`,
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Content-Length': String(object.size)
      } });
    }
    const object = await env.VOUCHERS.head(voucherKey(id));
    if (!object) return json({ error: 'Voucher no encontrado.' }, 404);
    const link = await env.VISITAS.prepare('SELECT registration_id, linked_at FROM umsha_voucher_links WHERE voucher_id = ?')
      .bind(id).first();
    return json({
      id, size: object.size, mime: object.httpMetadata?.contentType,
      uploadedAt: object.uploaded, registrationId: link?.registration_id ?? null, linkedAt: link?.linked_at ?? null
    });
  } catch {
    return json({ error: 'No se pudo consultar el voucher.' }, 503);
  }
}
