import { imageType, MAX_BYTES } from './voucher-images.js';
import { adultPdfVersion, ageError, juniorCategory, limaDate, namePattern, pdfVersion, textPattern, validPhone } from '../../js/registration-rules.js';
import { BodyTooLarge, InvalidBody, json, methodNotAllowed, readBytes } from './vouchers.js';
import {
  adultAgeRule, cleanExpiredRegistrationUploads, prepareRegistrationStorage, registrationDatabase, storeRegistration, takeRegistrationSlot
} from './registration-storage.js';

const maxFormBytes = MAX_BYTES + 16 * 1024;
const raceDate = '2027-01-24';
const fields = new Set([
  'nombres', 'apellidos', 'tipo_documento', 'documento', 'edad', 'fecha_nacimiento', 'ciudad',
  'celular', 'categoria', 'team', 'distancia', 'monto_centimos', 'metodo_pago', 'consentimiento', 'voucher'
]);
const adultFields = new Set([...fields,
  'emergencia_nombre', 'emergencia_telefono', 'lugar_firma', 'fecha_firma', 'version_pdf', 'acepta_dj']);
const juniorFields = new Set([...adultFields, 'tutor_nombre', 'tutor_dni', 'tutor_vinculo', 'tutor_celular']);

export class InvalidField extends Error {
  constructor(field, message) {
    super(message);
    this.field = field;
  }
}

function getText(form, field, limit, message, optional = false) {
  const value = form.get(field);
  if (optional && value === null) return '';
  if (typeof value !== 'string' || value.length > limit || /[\p{C}\p{Zl}\p{Zp}]/u.test(value)) {
    throw new InvalidField(field, message);
  }
  const text = value.normalize('NFC').trim().replace(/ +/g, ' ');
  if (!text && !optional) throw new InvalidField(field, message);
  return text;
}

function getChoice(form, field, choices, message) {
  const value = form.get(field);
  if (!choices.includes(value)) throw new InvalidField(field, message);
  return value;
}

function getPattern(form, field, limit, pattern, message, optional = false) {
  const value = getText(form, field, limit, message, optional);
  if (value && !pattern.test(value)) throw new InvalidField(field, message);
  return value;
}

function getAge(value) {
  const date = new Date(value + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value) {
    throw new InvalidField('fecha_nacimiento', 'Ingresa una fecha de nacimiento válida.');
  }
  const hadBirthday = raceDate.slice(5) >= value.slice(5);
  const age = Number(raceDate.slice(0, 4)) - date.getUTCFullYear() - (hadBirthday ? 0 : 1);
  return age;
}

function declarationData(form, participant) {
  function phone(field) {
    const message = 'Ingresa un teléfono válido en la declaración jurada.';
    const value = getText(form, field, 18, message);
    if (!validPhone(value)) throw new InvalidField(field, message);
    return value;
  }
  const junior = participant.categoria === juniorCategory;
  getChoice(form, 'acepta_dj', ['1'], junior ? 'El responsable debe aceptar la declaración jurada.' : 'Completa y acepta tu declaración jurada.');
  const dj = {
    emergencia_nombre: getPattern(form, 'emergencia_nombre', 78, namePattern, 'Revisa el nombre del contacto de emergencia.'),
    emergencia_telefono: phone('emergencia_telefono'),
    lugar_firma: getPattern(form, 'lugar_firma', 49, textPattern, 'Indica el lugar de la declaración.'),
    fecha_firma: getChoice(form, 'fecha_firma', [limaDate()], 'La fecha cambió. Vuelve a aceptar la declaración.'),
    version_pdf: getChoice(form, 'version_pdf', [junior ? pdfVersion : adultPdfVersion], 'La declaración cambió. Recarga la página y revísala.')
  };
  if (!junior) return dj;
  const dni = getPattern(form, 'tutor_dni', 8, /^\d{8}$/, 'Revisa el DNI del responsable.');
  if (dni === participant.documento) throw new InvalidField('tutor_dni', 'El responsable y el menor deben tener DNI distintos.');
  return {
    tutor_nombre: getPattern(form, 'tutor_nombre', 80, namePattern, 'Revisa el nombre del responsable.'),
    tutor_dni: dni,
    tutor_vinculo: getChoice(form, 'tutor_vinculo', ['Madre', 'Padre', 'Tutor legal'], 'Indica tu vínculo con el menor.'),
    tutor_celular: phone('tutor_celular'),
    ...dj
  };
}

const editable = new Set(['nombres', 'apellidos', 'documento', 'edad', 'ciudad', 'celular', 'categoria', 'team']);

export function registrationData(form, editing = false, manual = false) {
  const junior = !editing && form.get('categoria') === juniorCategory;
  const allowed = editing ? editable : manual ? fields : junior ? juniorFields : adultFields;
  const seen = new Set();
  for (const field of form.keys()) {
    if (!allowed.has(field) || seen.has(field)) {
      throw new InvalidField(undefined, 'El formulario contiene campos inesperados o repetidos. Recarga la página.');
    }
    seen.add(field);
  }

  // La alta manual y las versiones anteriores del formulario aún envían la fecha.
  if (form.has('fecha_nacimiento') && form.has('edad')) throw new InvalidField('edad', 'Indica solo la edad.');
  const age = form.has('fecha_nacimiento')
    ? String(getAge(getText(form, 'fecha_nacimiento', 10, 'Ingresa tu fecha de nacimiento.')))
    : form.get('edad');
  const category = getChoice(form, 'categoria', junior ? [juniorCategory] : ['MUJERES LIBRE', 'VARONES LIBRE'], 'Selecciona una categoría válida.');
  const error = ageError(age, category);
  if (error) throw new InvalidField(form.has('fecha_nacimiento') ? 'fecha_nacimiento' : 'edad', error);
  const phoneError = 'Ingresa un celular válido con 7 a 15 dígitos.';
  const data = {
    nombres: getPattern(form, 'nombres', 60, namePattern, 'Ingresa nombres válidos.'),
    apellidos: getPattern(form, 'apellidos', 60, namePattern, 'Ingresa apellidos válidos.'),
    tipo_documento: editing ? 'DNI' : getChoice(form, 'tipo_documento', ['DNI'], 'El tipo de documento debe ser DNI.'),
    documento: getPattern(form, 'documento', 8, /^\d{8}$/, 'El DNI debe tener exactamente 8 dígitos.'),
    edad: Number(age),
    ciudad: getPattern(form, 'ciudad', 100, textPattern, 'Ingresa una ciudad válida.'),
    celular: getPattern(form, 'celular', 24, /^\+?[\d ()-]+$/, phoneError).replace(/[ ()-]/g, ''),
    categoria: category,
    team: getPattern(form, 'team', 100, textPattern, 'Ingresa un nombre de equipo válido.', true)
  };
  if (!/^\+?\d{7,15}$/.test(data.celular)) throw new InvalidField('celular', phoneError);
  if (editing) return data;
  // El alta administrativa no equivale a la aceptación personal de una DJ.
  if (!manual) data.dj = declarationData(form, data);
  data.distancia = Number(getChoice(form, 'distancia', ['6'], 'La distancia de esta carrera es de 6 km.'));
  data.monto_centimos = Number(getChoice(form, 'monto_centimos', [junior ? '2500' : '3500'],
    junior ? 'La tarifa por menor es S/ 25.' : 'La preventa cuesta S/ 35.'));
  data.metodo_pago = getChoice(form, 'metodo_pago', ['YAPE'], 'El pago de preventa se realiza por Yape.');
  getChoice(form, 'consentimiento', ['1'], 'Acepta las condiciones para continuar.');
  return data;
}

async function submissionProof(token, data, bytes) {
  // Solo el mismo borrador, con los mismos datos y comprobante, puede recuperar su confirmación.
  if (!token) return null;
  const checksum = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const payload = new TextEncoder().encode(JSON.stringify([token, data, Array.from(checksum)]));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', payload));
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function submitRegistration(context, actor = null) {
  const { request, env } = context;
  if (request.method !== 'POST') return methodNotAllowed('POST');
  const { headers } = request;
  if (headers.get('Origin') !== new URL(request.url).origin) return json({ error: 'Origen no permitido.' }, 403);
  const contentType = headers.get('Content-Type') || '';
  if (!/^multipart\/form-data\s*;/i.test(contentType)) return json({ error: 'Se requiere el formulario con el voucher.' }, 415);
  if (Number(headers.get('Content-Length')) > maxFormBytes) return json({ error: 'El voucher supera el máximo de 5 MB.' }, 413);
  const ip = headers.get('CF-Connecting-IP');
  if (!ip || ip.length > 45 || !/^[0-9a-f:.]+$/i.test(ip)) {
    return json({ error: 'No se pudo verificar la conexión.' }, 403);
  }
  const bucket = env.VOUCHERS;
  if (!bucket) return json({ error: 'La inscripción no está disponible en este momento.' }, 503);
  const token = headers.get('Idempotency-Key');
  if (token !== null && !/^[0-9a-f]{32}$/.test(token)) return json({ error: 'Identificador de envío inválido.' }, 400);

  try {
    const body = await readBytes(request, maxFormBytes);
    const form = await new Response(body, { headers: { 'Content-Type': contentType } }).formData().catch(() => null);
    if (!form) return json({ error: 'No se pudo leer el formulario. Selecciona el voucher e inténtalo de nuevo.' }, 400);

    // Una sola D1 por solicitud, desde el control de intentos hasta la confirmación del registro.
    const junior = form.get('categoria') === juniorCategory;
    if (junior && actor) return json({ error: 'El responsable debe inscribir al menor en el formulario público.' }, 400);
    const { db, error, code } = await registrationDatabase(env, junior);
    if (error) {
      console.error(error);
      return json({ codigo: code, error: 'La inscripción de esta categoría no está disponible en este momento. Contacta a la organización.' }, 503);
    }
    if (!db) return json({ error: 'La inscripción no está disponible en este momento.' }, 503);
    await prepareRegistrationStorage(db, junior);
    if (!actor && !(await takeRegistrationSlot(db, ip))) {
      return json({ error: 'Se alcanzó el límite temporal de intentos. Intenta más tarde.' }, 429, { 'Retry-After': '600' });
    }
    context.waitUntil(cleanExpiredRegistrationUploads(db, bucket));

    const data = registrationData(form, false, Boolean(actor));
    if (!junior && data.edad === 17 && await adultAgeRule(db) !== 'vigente') {
      return json({ codigo: 'EDAD_17', field: 'edad', error: 'La organización aún debe habilitar el registro de participantes de 17 años. Espera antes de pagar.' }, 503);
    }
    const file = form.get('voucher');
    if (!(file instanceof Blob) || !file.size) throw new InvalidField('voucher', 'Selecciona la imagen de tu voucher.');
    if (file.size > MAX_BYTES) return json({ field: 'voucher', error: 'El voucher supera el máximo de 5 MB.' }, 413);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = await imageType(bytes);
    const declaredType = ['image/jpg', 'image/pjpeg', 'image/jfif'].includes(file.type) ? 'image/jpeg' : file.type;
    if (!type || (declaredType && declaredType !== 'application/octet-stream' && declaredType !== type.mime)) {
      return json({ field: 'voucher', error: 'Sube una imagen JPG, JPEG, PNG o WebP estática y válida, de hasta 16 megapíxeles y 8192 píxeles por lado.' }, 415);
    }

    const proof = await submissionProof(token, data, bytes);
    const receipt = await storeRegistration(db, bucket, data, bytes, type, proof, actor);
    if (!receipt) {
      return json({ field: 'documento', error: 'Este DNI ya tiene una inscripción. Si necesitas ayuda, contacta a la organización.' }, 409);
    }
    return json({ id: receipt.id, numero_orden: receipt.numero_orden, estado: 'PENDIENTE' }, 201);
  } catch (error) {
    if (error instanceof InvalidField) return json({ field: error.field, error: error.message }, 400);
    if (error instanceof BodyTooLarge) return json({ error: 'El voucher supera el máximo de 5 MB.' }, 413);
    if (error instanceof InvalidBody) return json({ error: 'El formulario está vacío.' }, 400);
    console.error('No se pudo procesar la inscripción.');
    return json({ error: 'No se pudo guardar la inscripción. Intenta nuevamente.' }, 503);
  }
}
