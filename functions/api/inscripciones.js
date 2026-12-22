import { submitRegistration } from '../_lib/registration.js';
import { registrationDatabase } from '../_lib/registration-storage.js';
import { json } from '../_lib/vouchers.js';

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === 'GET' && new URL(request.url).searchParams.get('registro') === 'menores') {
    const { code } = await registrationDatabase(env, true);
    if (code) return json({ disponible: false, codigo: code }, 503);
    if (typeof env.VOUCHERS?.put !== 'function') return json({ disponible: false, codigo: 'SIN_VOUCHERS' }, 503);
    return json({ disponible: true });
  }
  return submitRegistration(context);
}
