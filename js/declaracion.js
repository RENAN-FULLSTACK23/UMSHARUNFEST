import { animateStamp, createPreview, stampUrl, templateFor } from './declaration-pdf.js?v=5';
import { limaDate, namePattern, textPattern, validPhone } from './registration-rules.js?v=2';

const el = id => document.getElementById(id);
const check = el('check');
const form = el('declaration');
const accept = el('accept');
const send = el('send');
const scroll = el('scroll');
const stamp = el('stamp');
// El fragmento no se envía al pedir la página ni se incluye en la consulta HTTP.
const token = new URLSearchParams(location.hash.slice(1)).get('token');
let participant, permit, draw, template, accepted, timer;
let sending = false;

async function request(data) {
  const response = await fetch('/api/declaracion', {
    method: 'POST', credentials: 'omit', cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, ...data })
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error);
    error.status = response.status;
    throw error;
  }
  return result;
}

function clearPrivateData() {
  clearTimeout(timer);
  participant = permit = draw = accepted = null;
  form.hidden = true;
  form.reset();
  check.reset();
  for (const id of ['name', 'documento', 'edad', 'celular', 'categoria']) el(id).textContent = '';
  el('values').width = 0;
  stamp.hidden = true;
}

function stop(message) {
  clearPrivateData();
  check.hidden = true;
  el('access').hidden = false;
  el('notice').textContent = message;
  window.scrollTo(0, 0);
}

if (/^[a-f0-9]{64}$/.test(token || '')) check.hidden = false;
else stop('Abre el enlace personal completo que te envió la organización.');

check.onsubmit = async event => {
  event.preventDefault();
  if (el('verify').disabled) return;
  el('verify').disabled = true;
  el('notice').textContent = 'Verificando…';
  try {
    const result = await request({ action: 'verificar', dni: el('dni').value });
    participant = result.participant;
    permit = result.permit;
  } catch (error) {
    if ([410, 429].includes(error.status)) return stop(error.message);
    el('notice').textContent = error.status ? error.message : 'No se pudo verificar el DNI. Vuelve a intentarlo.';
    el('verify').disabled = false;
    el('dni').select();
    return;
  }
  check.reset();
  el('access').hidden = true;
  el('name').textContent = participant.nombres + ' ' + participant.apellidos;
  for (const key of ['documento', 'edad', 'celular', 'categoria']) el(key).textContent = participant[key];
  el('date').textContent = limaDate();
  form.hidden = false;
  el('heading').focus();
  timer = setTimeout(() => {
    if (!sending) stop('La verificación venció. Recarga la página para volver a ingresar tu DNI.');
  }, 1800000);
  template = templateFor(participant.categoria);
  el('original').href = template.pdf;
  el('page').src = template.preview;
  stamp.src = stampUrl;
  try {
    const [preview] = await Promise.all([createPreview(el('values'), template), el('page').decode(), stamp.decode()]);
    if (!participant) return;
    draw = preview;
    render();
  } catch {
    stop('No se pudo cargar el documento. Recarga la página para intentarlo de nuevo.');
  }
};

function values() {
  const data = Object.fromEntries([...new FormData(form)].map(([key, value]) =>
    [key, value.normalize('NFC').trim().replace(/ +/g, ' ')]));
  return { ...data, fecha_firma: el('date').textContent, version_pdf: template.version };
}

function render() {
  if (!draw || sending) return;
  const dj = values();
  draw(participant, dj);
  let message = '';
  if (!namePattern.test(dj.emergencia_nombre)) message = 'Completa el nombre del contacto de emergencia.';
  else if (!validPhone(dj.emergencia_telefono)) message = 'Revisa el teléfono de emergencia.';
  else if (!textPattern.test(dj.lugar_firma)) message = 'Indica el lugar de la declaración.';
  accept.disabled = Boolean(message);
  send.disabled = stamp.hidden = Boolean(message) || !accept.checked;
  el('guidance').classList.toggle('ready', !send.disabled);
  el('guidance').textContent = message || (accept.checked ? 'Declaración aceptada. Confirma el envío.'
    : 'Lee el documento y marca la casilla para continuar.');
}

function resetConsent() {
  accepted = null;
  accept.checked = false;
  el('date').textContent = limaDate();
  el('error').textContent = '';
  render();
}

el('fields').oninput = resetConsent;
accept.onchange = () => {
  if (!accept.checked || el('date').textContent !== limaDate()) return resetConsent();
  accepted = JSON.stringify(values());
  render();
  scroll.scrollTop = scroll.scrollHeight;
  scroll.scrollLeft = (scroll.scrollWidth - scroll.clientWidth) / 2;
  animateStamp(stamp);
};

el('zoom').onclick = event => {
  const expanded = scroll.classList.toggle('expanded');
  event.currentTarget.textContent = expanded ? 'Ajustar' : 'Ampliar';
  event.currentTarget.setAttribute('aria-pressed', String(expanded));
};

form.onsubmit = async event => {
  event.preventDefault();
  if (sending || send.disabled || !accept.checked || !participant) return;
  const dj = values();
  if (dj.fecha_firma !== limaDate() || accepted !== JSON.stringify(dj)) return resetConsent();
  sending = send.disabled = accept.disabled = el('fields').disabled = true;
  el('error').textContent = '';
  send.textContent = 'Enviando…';
  try {
    await request({ action: 'enviar', permit, ...dj, acepta_dj: '1' });
    clearPrivateData();
    history.replaceState(null, '', location.pathname);
    el('done').hidden = false;
    el('receipt').focus();
  } catch (error) {
    if (error.status === 410) return stop(error.message);
    sending = el('fields').disabled = false;
    send.textContent = 'Confirmar y enviar DJ';
    resetConsent();
    el('error').textContent = error.status ? error.message : 'No pudimos confirmar la recepción. Verifica tu conexión e inténtalo nuevamente.';
  }
};

window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
window.addEventListener('hashchange', () => location.reload());
window.addEventListener('pagehide', clearPrivateData);
