import { withAdmin } from '../../_lib/admin-auth.js';
import { issueLink } from '../../_lib/declaration-links.js';
import * as model from '../../_lib/admin-model.js';
import { InvalidField, registrationData, submitRegistration } from '../../_lib/registration.js';
import { adultAgeRule, registrationDatabase } from '../../_lib/registration-storage.js';
import { BodyTooLarge, InvalidBody, json, methodNotAllowed, privateHeaders, readBytes, voucherIdPattern } from '../../_lib/vouchers.js';

const states = ['PENDIENTE', 'CONFIRMADO', 'OBSERVADO'];
const categories = ['MUJERES LIBRE', 'VARONES LIBRE'];
const invalid = () => json({ error: 'Revisa los datos de la solicitud.' }, 400);
const conflict = () => json({ error: 'El registro cambió o el DNI ya está registrado. Actualiza la lista y revisa la papelera.' }, 409);
const ownershipError = () => json({ error: 'No se pudo verificar la pertenencia del voucher.' }, 409);

function filters(params, junior) {
  const page = Number(params.get('page') ?? 1);
  const view = params.get('view') || 'activos';
  const query = (params.get('q') || '').trim();
  const status = params.get('estado') || '';
  const category = params.get('categoria') || '';
  const dj = params.get('dj') || '';
  if (dj && (junior || view !== 'activos' || !model.validDJFilter(dj))) return null;
  if (!Number.isInteger(page) || page < 1 || page > 1000000 || query.length > 100 ||
      !['activos', 'papelera', 'historial'].includes(view) ||
      (status && !states.includes(status)) || (category && !categories.includes(category))) return null;
  return { page, query, status, category, junior, dj, trash: view === 'papelera', history: view === 'historial' };
}

function csvCell(value) {
  let text = String(value ?? '').replace(/[\r\n\t]/g, ' ');
  if (/^\s*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

async function exportCsv(db, options, actor) {
  const rows = await model.exportRows(db, options);
  const lines = ['N.º de orden;Nombres;Apellidos;Tipo;Documento;Edad;Ciudad;Celular;Categoría;Equipo;Km;Monto (S/);Método de pago;Estado;Fecha;Código'];
  for (const row of rows) {
    const amount = (row.monto_centimos / 100).toFixed(2);
    lines.push([row.numero_orden, row.nombres, row.apellidos, row.tipo_documento, row.documento, row.edad, row.ciudad,
      row.celular, row.categoria, row.team, row.distancia, amount, row.metodo_pago, row.estado,
      row.fecha_registro, row.id].map(csvCell).join(';'));
  }
  await model.logAction(db, actor, 'EXPORTACIÓN CSV');
  // Excel detecta UTF-8 con el BOM justo antes de los encabezados, sin la directiva sep=.
  const csv = new TextEncoder().encode('\uFEFF' + lines.join('\r\n') + '\r\n');
  return new Response(csv, { headers: {
    ...privateHeaders, 'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="umsha-inscritos.csv"'
  } });
}

async function voucher(env, row, actor) {
  const object = await model.ownedVoucher(env, row, true);
  if (object === false) return ownershipError();
  if (!object) return json({ error: 'Voucher no encontrado.' }, 404);
  const mime = object.httpMetadata?.contentType;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) return ownershipError();
  await model.logAction(env.INSCRIPCIONES, actor, 'CONSULTA DE VOUCHER', row.id);
  return new Response(object.body, { headers: {
    ...privateHeaders, 'Content-Type': mime, 'Content-Disposition': 'inline',
    'Cross-Origin-Resource-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'none'; sandbox"
  } });
}

async function update(db, row, body, actor) {
  if (row.deleted_at || !states.includes(body.estado) || row.tipo_documento !== 'DNI') return invalid();
  const form = new FormData();
  for (const [field, value] of Object.entries(body)) {
    if (field === 'estado' || field === 'revision') continue;
    if (typeof value !== 'string') return invalid();
    form.append(field, value);
  }
  const data = registrationData(form, true);
  data.estado = body.estado;
  const action = row.estado === data.estado ? 'EDICIÓN' : 'EDICIÓN · ' + row.estado + ' → ' + data.estado;
  return await model.change(db, row, actor, action, data) ? json({ ok: true }) : conflict();
}

async function mutate({ env, request }, row, session, actor, junior, body) {
  const db = env.INSCRIPCIONES;
  if (request.method === 'PATCH' && body?.action === 'aprobar_dj') {
    if (row.deleted_at || row.purging || body.confirm !== true) return invalid();
    const aprobada_en = Math.floor(Date.now() / 1000);
    const revision = body.revision === row.revision &&
      await model.change(db, row, actor, 'APROBACIÓN DE DJ', { aprobada_en });
    if (!revision) return json({ error: 'La inscripción cambió o la DJ ya no está pendiente. Vuelve a abrirla para revisar su estado.' }, 409);
    return json({ revision, aprobada_en });
  }
  if (!body || body.revision !== row.revision) return conflict();
  if (request.method === 'PUT') {
    const paymentOnly = Object.keys(body).every(key => ['revision', 'estado'].includes(key));
    if (!paymentOnly) return junior ? invalid() : update(db, row, body, actor);
    if (row.deleted_at || !states.includes(body.estado)) return invalid();
    const action = 'PAGO · ' + row.estado + ' → ' + body.estado;
    return await model.change(db, row, actor, action, { estado: body.estado }) ? json({ ok: true }) : conflict();
  }
  if (request.method === 'PATCH') {
    if (body.action === 'preparar' && row.deleted_at) {
      const token = await model.preparePurge(db, row, session);
      return token ? json({ token }) : conflict();
    }
    const trash = body.action === 'papelera' && !row.deleted_at && body.confirm === true;
    const restore = body.action === 'restaurar' && row.deleted_at && !row.purging;
    if (!trash && !restore) return invalid();
    return await model.change(db, row, actor, trash ? 'A PAPELERA' : 'RESTAURAR') ? json({ ok: true }) : conflict();
  }
  if (!row.deleted_at || body.confirm !== true || !voucherIdPattern.test(body.token || '')) return invalid();
  if (await model.ownedVoucher(env, row) === false) return ownershipError();
  // Bloquear la restauración antes de tocar R2. Si D1 o R2 falla, la papelera permite reintentar.
  const revision = await model.change(db, row, actor, 'INICIAR BORRADO', null, { token: body.token, session });
  if (!revision) return conflict();
  if (!(await model.removeVoucher(env, row))) return ownershipError();
  return await model.finishPurge(db, row, revision, actor) ? json({ ok: true }) : conflict();
}

export const onRequest = withAdmin(async (context, session) => {
  const { request } = context;
  const params = new URL(request.url).searchParams;
  const junior = params.get('registro') === 'menores';
  const { db, error } = await registrationDatabase(context.env, junior);
  if (error) return json({ error }, 503);
  if (!db) return json({ error: 'Registro no habilitado.' }, 503);
  const env = { INSCRIPCIONES: db, VOUCHERS: context.env.VOUCHERS };
  const id = params.get('id');
  const actor = session.slice(0, 12);
  const action = params.get('action');
  await model.migrate(db, junior);
  if (request.method === 'POST') return junior ? invalid() : submitRegistration(context, actor);
  if (request.method === 'GET' && !id) {
    const options = filters(params, junior);
    if (!options) return invalid();
    if (action === 'csv' && !options.trash && !options.history) return exportCsv(db, options, actor);
    if (action) return invalid();
    const result = await model.list(db, options);
    if (!junior) result.ageRule = await adultAgeRule(db);
    return json(result);
  }
  if (!['GET', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return methodNotAllowed('GET, POST, PUT, PATCH, DELETE');
  const ageMigration = request.method === 'PATCH' && !id && action === 'habilitar_17' && params.get('registro') === 'adultos';
  if (!ageMigration && !voucherIdPattern.test(id || '')) return invalid();
  const row = ageMigration ? null : await model.findRegistration(db, id, request.method === 'GET' && action !== 'voucher');
  if (!ageMigration && !row) return json({ error: 'Inscripción no encontrada.' }, 404);
  if (request.method === 'GET') {
    if (action === 'voucher') return voucher(env, row, actor);
    const { voucher_key, ...details } = row;
    details.dj = await db.prepare(`SELECT d.*, p.aprobada_en FROM declaraciones d
      LEFT JOIN umsha_dj_aprobaciones p ON p.inscripcion_id = d.inscripcion_id
      WHERE d.inscripcion_id = ?`).bind(row.id).first();
    if (details.dj) await model.logAction(db, actor, 'CONSULTA DE DECLARACIÓN', row.id);
    return json({ ...details, hasVoucher: Boolean(voucher_key) });
  }
  try {
    if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return invalid();
    const body = JSON.parse(new TextDecoder().decode(await readBytes(request, 4096)));
    if (ageMigration) {
      if (body?.confirm !== true) return invalid();
      return await model.enableAge17(db, actor) ? json({ ok: true })
        : json({ error: 'La restricción de edad de esta base requiere revisión manual.' }, 409);
    }
    if (request.method === 'PATCH' && body?.action === 'enlace_dj') {
      if (junior || row.deleted_at || row.purging || typeof body.renew !== 'boolean') return invalid();
      if (body.revision !== row.revision) return conflict();
      const link = await issueLink(db, context.env.ADMIN_ACCESS_KEY, row, actor, body.renew);
      return link ? json(link) : json({ error: 'Revisa que la ficha esté activa, tenga DNI y siga sin DJ.' }, 409);
    }
    return await mutate({ env, request }, row, session, actor, junior, body);
  } catch (error) {
    if (error instanceof InvalidField) return json({ error: error.message }, 400);
    if (error instanceof BodyTooLarge) return json({ error: 'Solicitud demasiado grande.' }, 413);
    if (error instanceof SyntaxError || error instanceof InvalidBody) return invalid();
    throw error;
  }
});
