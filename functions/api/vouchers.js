import { imageType, MAX_BYTES } from '../_lib/voucher-images.js';
import { BodyTooLarge, InvalidBody, json, methodNotAllowed, readBytes, takeUploadSlot, uploadConfigured, voucherKey } from '../_lib/vouchers.js';

async function verifyTurnstile(token, ip, host, secret) {
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret, response: token, remoteip: ip }),
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new Error('Siteverify no disponible');
  const result = await response.json();
  return result.success === true && result.hostname === host && result.action === 'voucher_upload';
}

export async function onRequest({ request, env }) {
  if (!['GET', 'POST'].includes(request.method)) return methodNotAllowed('GET, POST');
  if (!uploadConfigured(env)) return json({ error: 'La carga privada de vouchers aún no está habilitada.' }, 503);
  if (request.method === 'GET') return json({ siteKey: env.VOUCHER_TURNSTILE_SITE_KEY });
  const url = new URL(request.url);
  const { headers } = request;
  if (headers.get('Origin') !== url.origin) return json({ error: 'Origen no permitido.' }, 403);
  if (headers.get('Content-Type') !== 'application/octet-stream') return json({ error: 'Se requiere el archivo de imagen.' }, 415);
  if (Number(headers.get('Content-Length')) > MAX_BYTES) return json({ error: 'El archivo supera los 5 MB.' }, 413);
  const token = headers.get('X-Voucher-Challenge');
  const ip = headers.get('CF-Connecting-IP');
  if (!token || token.length > 2048 || !ip) return json({ error: 'Completa la verificación para continuar.' }, 400);
  try {
    if (!(await verifyTurnstile(token, ip, url.hostname, env.VOUCHER_TURNSTILE_SECRET))) {
      return json({ error: 'La verificación venció o no es válida. Inténtalo otra vez.' }, 403);
    }
    if (!(await takeUploadSlot(env, ip))) {
      return json({ error: 'Se alcanzó el límite temporal de cargas.' }, 429);
    }
    const bytes = await readBytes(request, MAX_BYTES);
    const type = await imageType(bytes);
    if (!type) return json({ error: 'Sube una imagen JPG, JPEG, PNG o WebP estática y válida, de hasta 5 MB.' }, 415);
    const id = crypto.randomUUID();
    const stored = await env.VOUCHERS.put(voucherKey(id), bytes, {
      onlyIf: { etagDoesNotMatch: '*' },
      httpMetadata: { contentType: type.mime },
      customMetadata: { extension: type.extension }
    });
    if (!stored) return json({ error: 'No se pudo reservar el código. Intenta nuevamente.' }, 503);
    return json({ id }, 201);
  } catch (error) {
    if (error instanceof BodyTooLarge) return json({ error: 'El archivo supera los 5 MB.' }, 413);
    if (error instanceof InvalidBody) return json({ error: 'El archivo está vacío.' }, 400);
    return json({ error: 'La carga privada no está disponible en este momento.' }, 503);
  }
}
