import { submitRegistration } from '../_lib/registration.js';
import { juniorDatabase } from '../_lib/registration-storage.js';
import { json } from '../_lib/vouchers.js';

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === 'GET' && new URL(request.url).searchParams.get('registro') === 'menores') {
    const { db } = await juniorDatabase(env);
    const disponible = Boolean(db && env.VOUCHERS);
    return json({ disponible }, disponible ? 200 : 503);
  }
  return submitRegistration(context);
}
