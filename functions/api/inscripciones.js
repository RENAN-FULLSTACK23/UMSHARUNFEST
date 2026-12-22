import { submitRegistration } from '../_lib/registration.js';
import { adultAgeRule, registrationDatabase } from '../_lib/registration-storage.js';
import { json } from '../_lib/vouchers.js';

export async function onRequest(context) {
  const { request, env } = context;
  const registry = new URL(request.url).searchParams.get('registro');
  if (request.method === 'GET' && ['menores', 'adultos'].includes(registry)) {
    const { db, code } = await registrationDatabase(env, registry === 'menores');
    if (code) return json({ disponible: false, codigo: code }, 503);
    if (!db) return json({ disponible: false, codigo: 'SIN_VINCULO' }, 503);
    if (typeof env.VOUCHERS?.put !== 'function') return json({ disponible: false, codigo: 'SIN_VOUCHERS' }, 503);
    if (registry === 'adultos') {
      try {
        const rule = await adultAgeRule(db);
        return json({ disponible: true, edad_minima: rule === 'vigente' ? 17 : 18 });
      } catch {
        return json({ disponible: false, codigo: 'CONSULTA_FALLIDA' }, 503);
      }
    }
    return json({ disponible: true });
  }
  return submitRegistration(context);
}
