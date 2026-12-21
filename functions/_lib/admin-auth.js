import { getAdminSession, sameOrigin } from './admin-session.js';
import { json, privateHeaders } from './vouchers.js';

export function redirect(path, cookie) {
  const headers = new Headers({ ...privateHeaders, Location: path });
  if (cookie) headers.set('Set-Cookie', cookie);
  return new Response(null, { status: 303, headers });
}

export function withAdmin(controller, page = false) {
  return async context => {
    const { request, env } = context;
    if (request.method !== 'GET' && !sameOrigin(request)) return json({ error: 'Origen no permitido.' }, 403);
    try {
      const session = await getAdminSession(request, env);
      if (!session) {
        return page ? redirect('/#acceso-administrativo') : json({ error: 'Vuelve a iniciar sesión.' }, 401);
      }
      return await controller(context, session);
    } catch {
      return json({ error: 'No se pudo completar la operación. Actualiza y vuelve a intentarlo.' }, 503);
    }
  };
}
