import { sameOrigin } from '../_lib/admin-session.js';
import { receiveDeclaration, verifyDNI } from '../_lib/declaration-links.js';
import { declarationData, InvalidField } from '../_lib/registration.js';
import { registrationDatabase } from '../_lib/registration-storage.js';
import { InvalidBody, json, methodNotAllowed, readBytes } from '../_lib/vouchers.js';

const validSecret = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const invalid = () => json({ error: 'Revisa los datos enviados.' }, 400);
const unavailable = () => json({ error: 'No se pudo consultar la declaración. Inténtalo nuevamente.' }, 503);
const fields = ['emergencia_nombre', 'emergencia_telefono', 'lugar_firma', 'fecha_firma', 'version_pdf', 'acepta_dj'];

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return methodNotAllowed('POST');
  if (!sameOrigin(request)) return json({ error: 'Origen no permitido.' }, 403);
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return invalid();
  try {
    const body = JSON.parse(new TextDecoder().decode(await readBytes(request, 4096)));
    if (!validSecret(body?.token)) return invalid();
    const { db } = await registrationDatabase(env, false);
    if (!db) return unavailable();
    if (body.action === 'verificar') {
      if (typeof body.dni !== 'string' || !/^\d{8}$/.test(body.dni)) return invalid();
      const result = await verifyDNI(db, body.token, body.dni);
      if (!result) return json({ error: 'El enlace venció, se bloqueó o ya se utilizó. Contacta a la organización.' }, 410);
      if (result.participant) return json(result);
      if (!result.remaining) return json({ error: 'Enlace bloqueado por cinco intentos fallidos. Solicita uno nuevo a la organización.' }, 429);
      return json({ error: 'El DNI no coincide. ' + (result.remaining === 1 ? 'Queda un intento.' : 'Quedan ' + result.remaining + ' intentos.') }, 403);
    }
    if (body.action !== 'enviar' || !validSecret(body.permit)) return invalid();
    const form = new FormData();
    for (const key of fields) {
      if (typeof body[key] !== 'string') return invalid();
      form.set(key, body[key]);
    }
    const dj = declarationData(form, false);
    const saved = await receiveDeclaration(db, body.token, body.permit, dj);
    return saved ? json({ ok: true }, 201)
      : json({ error: 'La verificación venció o el enlace ya no está disponible. Abre de nuevo el enlace recibido.' }, 410);
  } catch (error) {
    if (error instanceof InvalidField) return json({ error: error.message, field: error.field }, 400);
    if (error instanceof SyntaxError || error instanceof InvalidBody) return invalid();
    return unavailable();
  }
}
