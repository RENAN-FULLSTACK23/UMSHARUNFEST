// node --experimental-sqlite --experimental-default-type=module tests/declaracion.mjs
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createAdminSession } from '../functions/_lib/admin-session.js';
import { onRequest as admin } from '../functions/api/admin/inscripciones.js';
import { onRequest as publicDJ } from '../functions/api/declaracion.js';
import { adultPdfVersion, limaDate } from '../js/registration-rules.js';

// Adaptador en memoria para las consultas y los lotes transaccionales de D1.
export function database(junior = false) {
  const sql = new DatabaseSync(':memory:');
  if (junior) sql.exec(readFileSync(new URL('../sql/dj-menores.sql', import.meta.url), 'utf8'));
  else sql.exec(`CREATE TABLE inscripciones (id TEXT PRIMARY KEY, nombres TEXT, apellidos TEXT, tipo_documento TEXT,
    documento TEXT, edad INTEGER NOT NULL CHECK (edad >= 17), ciudad TEXT, celular TEXT, categoria TEXT, team TEXT,
    distancia INTEGER, monto_centimos INTEGER, metodo_pago TEXT, voucher_key TEXT, estado TEXT, consentimiento INTEGER,
    fecha_registro TEXT)`);
  const db = {
    prepare(query) {
      let values = [];
      return {
        bind(...params) { values = params; return this; },
        run() {
          const stmt = sql.prepare(query);
          const results = /\?\d/.test(query)
            ? stmt.all(Object.fromEntries(values.map((v, i) => ['?' + (i + 1), v]))) : stmt.all(...values);
          return { results, meta: sql.prepare('SELECT changes() AS changes').get() };
        },
        all() { return this.run(); },
        first(field) { const row = this.run().results[0]; return (field ? row?.[field] : row) ?? null; }
      };
    },
    batch(queries) {
      sql.exec('BEGIN');
      try {
        const results = queries.map(q => q.run());
        sql.exec('COMMIT');
        return results;
      } catch (error) {
        sql.exec('ROLLBACK');
        console.error(error);
        throw error;
      }
    }
  };
  return { db, sql };
}

export async function setup() {
  const { db, sql } = database();
  const env = { INSCRIPCIONES: db, ADMIN_ACCESS_KEY: 'a'.repeat(64) };
  const origin = 'https://example.test';
  const cookie = (await createAdminSession(new Request(origin), env)).split(';')[0];
  const ids = ['MUJERES LIBRE', 'VARONES LIBRE'].map((category, index) => {
    const id = crypto.randomUUID();
    sql.prepare(`INSERT INTO inscripciones VALUES (?, ?, 'Pérez', 'DNI', ?, 22, 'Rioja', '987654321', ?, '',
      6, 3500, 'YAPE', 'original.jpg', 'CONFIRMADO', 1, '2026-12-01')`)
      .run(id, index ? 'Carlos' : 'Ana', '0123456' + index, category);
    return id;
  });
  const call = async (handler, params, body, method = body ? 'PATCH' : 'GET') => {
    const request = new Request(origin + '/?' + new URLSearchParams(params), {
      method, headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const response = await handler({ request, env });
    return { status: response.status, ...await response.json() };
  };
  const panel = (params, body, method) => call(admin, params, body, method);
  const submit = body => call(publicDJ, {}, body, 'POST');
  return { panel, submit, ids, sql, env, cookie };
}

async function test() {
  const { panel, submit, ids: [id, other], sql, env, cookie } = await setup();
  const original = sql.prepare('SELECT * FROM inscripciones WHERE id = ?').get(id);
  const issue = (revision, renew = false) => panel({ id }, { action: 'enlace_dj', revision, renew });
  const verify = (token, dni = '01234560') => submit({ action: 'verificar', token, dni });
  const count = async (dj, total) => assert.equal((await panel({ dj })).total, total, dj);
  await count('', 2);
  await count('sin', 2);
  const minors = database(true);
  env.DJ_MENORES = minors.db;
  assert.equal((await panel({ registro: 'menores' })).total, 0);
  assert.equal((await panel({ registro: 'menores', dj: 'sin' })).status, 400);
  assert.equal(minors.sql.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'umsha_dj_enlaces'").get(), undefined);
  assert.equal((await admin({ env, request: new Request('https://example.test/') })).status, 401);
  assert.equal((await panel({ dj: 'incorrecto' })).status, 400);
  const link = await issue('0');
  assert.equal(link.status, 200);
  assert.equal((await issue('0')).status, 409);
  await count('vigente', 1);
  await count('sin', 2);
  assert.equal((await panel({ dj: 'vigente', categoria: 'VARONES LIBRE' })).total, 0);
  const csv = await admin({ env, request: new Request('https://example.test/?action=csv&dj=vigente', { headers: { cookie } }) });
  const content = await csv.text();
  assert.ok(content.includes(id) && !content.includes(other) && !content.includes(link.token));
  assert.equal((await verify('0'.repeat(64))).status, 410);
  for (let i = 0; i < 5; i++) {
    const result = await verify(link.token, '01234561');
    assert.equal(result.status, i === 4 ? 429 : 403);
    assert.equal(result.participant, undefined);
    if (i === 2) assert.equal((await issue(link.revision)).token, link.token);
  }
  assert.equal((await verify(link.token)).status, 410);
  await count('vencido', 1);
  const renewed = await issue(link.revision, true);
  const verified = await verify(renewed.token);
  assert.equal(verified.participant.nombres, 'Ana');
  assert.equal(verified.participant.voucher_key, undefined);
  const entry = { action: 'enviar', token: renewed.token, permit: verified.permit, emergencia_nombre: 'María Pérez',
    emergencia_telefono: '987654321', lugar_firma: 'Rioja', fecha_firma: limaDate(), version_pdf: adultPdfVersion, acepta_dj: '1' };
  assert.equal((await submit({ ...entry, acepta_dj: '0' })).status, 400);
  assert.equal((await submit({ ...entry, fecha_firma: '01/01/2020' })).status, 400);
  assert.equal((await submit({ ...entry, version_pdf: '0'.repeat(64) })).status, 400);
  assert.equal((await submit({ ...entry, permit: '1'.repeat(64) })).status, 410);
  const next = await issue(renewed.revision, true);
  assert.equal((await submit(entry)).status, 410);
  assert.equal((await verify(renewed.token)).status, 410);
  entry.token = next.token;
  entry.permit = (await verify(next.token)).permit;
  sql.exec('UPDATE umsha_dj_enlaces SET permiso_hasta = 0');
  assert.equal((await submit(entry)).status, 410);
  entry.permit = (await verify(next.token)).permit;
  assert.equal((await panel({ id }, { revision: next.revision, estado: 'CONFIRMADO' }, 'PUT')).status, 200);
  const results = await Promise.all([submit(entry), submit(entry)]);
  assert.deepEqual(results.map(x => x.status).sort(), [201, 410]);
  assert.deepEqual(sql.prepare('SELECT * FROM inscripciones WHERE id = ?').get(id), original);
  assert.equal((await verify(entry.token)).status, 410);
  await count('pendientes', 1);
  await count('vigente', 0);
  await count('sin', 1);
  const details = await panel({ id });
  assert.equal(details.dj.emergencia_nombre, entry.emergencia_nombre);
  assert.equal((await issue(details.revision, true)).status, 409);
  assert.equal((await panel({ id }, { action: 'aprobar_dj', revision: details.revision, confirm: true })).status, 200);
  await count('aprobadas', 1);
  await count('pendientes', 0);

  const second = await panel({ id: other }, { action: 'enlace_dj', revision: '0', renew: false });
  assert.equal((await verify(second.token, '01234561')).participant.nombres, 'Carlos');
  sql.exec('UPDATE umsha_dj_enlaces SET expira_en = 0');
  assert.equal((await verify(second.token, '01234561')).status, 410);
  await count('vencido', 1);
  const third = await panel({ id: other }, { action: 'enlace_dj', revision: second.revision, renew: true });
  const edit = { revision: third.revision, nombres: 'José', apellidos: 'Pérez', documento: '01234561', edad: '22',
    celular: '987654321', ciudad: 'Rioja', categoria: 'VARONES LIBRE', team: '', estado: 'CONFIRMADO' };
  assert.equal((await panel({ id: other }, edit, 'PUT')).status, 200);
  assert.equal((await verify(third.token, '01234561')).status, 410);
  const fourth = await panel({ id: other }, { action: 'enlace_dj', revision: (await panel({ id: other })).revision, renew: false });
  assert.equal((await panel({ id: other }, { revision: fourth.revision, action: 'papelera', confirm: true })).status, 200);
  assert.equal((await verify(fourth.token, '01234561')).status, 410);
  console.log('OK · Enlaces, DNI, vigencia, filtros, protección de datos, recepción y aprobación.');
}

if (process.argv[1]?.endsWith('declaracion.mjs')) await test();
