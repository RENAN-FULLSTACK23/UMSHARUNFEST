import { redirect, withAdmin } from './_lib/admin-auth.js';
import { endAdminSession } from './_lib/admin-session.js';
import { methodNotAllowed, privateHeaders } from './_lib/vouchers.js';
import { adminView } from './_lib/admin-view.js';

export const onRequest = withAdmin(async ({ request, env }, session) => {
  if (request.method === 'POST') return redirect('/', await endAdminSession(session, env));
  if (request.method !== 'GET') return methodNotAllowed('GET, POST');
  return new Response(adminView, { headers: {
    ...privateHeaders,
    'Content-Type': 'text/html; charset=utf-8',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' blob:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
  } });
}, true);
