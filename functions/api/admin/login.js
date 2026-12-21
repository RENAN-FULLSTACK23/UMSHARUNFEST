import { authorize, json, methodNotAllowed, privateHeaders } from '../../_lib/vouchers.js';
import { adminConfigured, createAdminSession, sameOrigin, takeLoginAttempt } from '../../_lib/admin-session.js';

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return methodNotAllowed('POST');
  if (!sameOrigin(request)) return json({ error: 'Origen no permitido.' }, 403);
  if (!adminConfigured(env)) return json({ error: 'Acceso administrativo no disponible.' }, 503);
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip || !/^[0-9a-f:.]{1,45}$/i.test(ip)) return json({ error: 'No se pudo verificar la conexión.' }, 403);

  try {
    if (!(await takeLoginAttempt(env.INSCRIPCIONES, ip))) {
      return json({ error: 'Demasiados intentos.' }, 429, { 'Retry-After': '600' });
    }
    const denied = await authorize(request, env.ADMIN_ACCESS_KEY);
    if (denied) return denied;
    return new Response(null, {
      status: 204, headers: { ...privateHeaders, 'Set-Cookie': await createAdminSession(request, env) }
    });
  } catch {
    return json({ error: 'Acceso administrativo no disponible.' }, 503);
  }
}
