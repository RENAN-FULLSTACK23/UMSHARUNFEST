import { animateStamp, createPreview, downloadDeclaration, stampUrl, templateFor } from './declaration-pdf.js?v=5';
import { ageError, juniorCategory, limaDate, namePattern, textPattern } from './registration-rules.js?v=2';

const nineDigits = /^[0-9]{9}$/;

export function initDeclaration(main, updateSubmit) {
  const el = id => document.getElementById(id);
  const dialog = el('dj-dialog');
  const form = el('dj-form');
  const category = el('category');
  const accept = el('dj-accept');
  const confirm = el('dj-confirm');
  const stamp = el('dj-stamp');
  const notice = el('dj-notice');
  const scroll = el('dj-scroll');
  const page = el('dj-page');
  const identity = ['nombres', 'apellidos', 'documento', 'edad'];
  const defaultRule = el('age-rule').textContent;
  let draw;
  let loadedTemplate;
  let loadId = 0;
  let approved;
  let animation;
  const junior = () => category.value === juniorCategory;
  const clean = value => value.normalize('NFC').trim().replace(/ +/g, ' ');
  const person = () => {
    const values = Object.fromEntries(identity.map(key => [key, clean(main.elements[key].value)]));
    values.categoria = category.value;
    if (!junior()) values.celular = main.elements.celular.value.replace(/[ ()-]/g, '');
    return values;
  };
  const declaration = () => ({
    ...Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, clean(value)])),
    version_pdf: templateFor(category.value).version
  });
  const snapshot = () => JSON.stringify([person(), declaration()]);
  const ready = () => Boolean(approved && approved === snapshot() && el('dj-date').value === limaDate());

  function resetConsent() {
    approved = null;
    animation?.cancel();
    animation = null;
    accept.checked = false;
    stamp.hidden = true;
    confirm.disabled = true;
    el('dj-copy').disabled = true;
  }

  function sync() {
    const selected = Boolean(category.value);
    const complete = selected && ready();
    el('dj-summary').hidden = !selected;
    el('dj-summary-title').textContent = junior() ? 'Declaración jurada del responsable' : 'Declaración jurada del participante';
    el('dj-summary').toggleAttribute('data-ready', complete);
    el('dj-state').textContent = complete ? 'Declaración aceptada. Se enviará junto con la inscripción.'
      : junior() ? 'Falta la autorización del adulto responsable para enviar la inscripción.'
      : 'Completa y acepta tu declaración jurada para enviar la inscripción.';
    el('dj-open').textContent = complete ? 'Revisar declaración' : 'Completar declaración';
    el('price-label').textContent = junior() ? 'Tarifa por menor' : 'Preventa';
    el('price').textContent = junior() ? 'S/ 25' : 'S/ 35';
    main.elements.monto_centimos.value = junior() ? '2500' : '3500';
    el('age-rule').textContent = junior() ? 'Para participar de los 10 a los 16 años se requiere la declaración jurada del adulto responsable.'
      : selected ? 'Debes tener al menos 17 años el día de la carrera.' : defaultRule;
    updateSubmit(selected, complete);
  }

  function invalidParticipant() {
    const data = person();
    if (!namePattern.test(data.nombres)) return 'nombres';
    if (!namePattern.test(data.apellidos)) return 'apellidos';
    if (!/^\d{8}$/.test(data.documento)) return 'documento';
    if (ageError(data.edad, category.value)) return 'edad';
    if (!nineDigits.test(main.elements.celular.value)) return 'celular';
    return '';
  }

  function validationMessage() {
    const missing = invalidParticipant();
    if (missing === 'edad') return ageError(person().edad, category.value);
    if (missing === 'celular') return 'Completa tu celular de 9 dígitos sin espacios en la inscripción.';
    if (missing) return 'Completa los nombres, los apellidos y el DNI en la inscripción.';
    const dj = declaration();
    const errors = [];
    const check = (id, valid, message) => {
      el(id).closest('.registration-field').toggleAttribute('data-valid', valid);
      if (!valid) errors.push(message);
    };
    if (junior()) {
      check('dj-name', namePattern.test(dj.tutor_nombre), 'Ingresa los nombres y apellidos del responsable.');
      check('dj-dni', /^\d{8}$/.test(dj.tutor_dni) && dj.tutor_dni !== person().documento,
        'El DNI del responsable debe tener 8 dígitos y ser distinto al del menor.');
      check('dj-relation', Boolean(dj.tutor_vinculo), 'Selecciona el vínculo con el menor.');
      check('dj-phone', nineDigits.test(el('dj-phone').value), 'Ingresa los 9 dígitos del celular del responsable sin espacios.');
    }
    check('dj-contact', namePattern.test(dj.emergencia_nombre), 'Ingresa el nombre del contacto de emergencia.');
    check('dj-emergency', nineDigits.test(el('dj-emergency').value), 'Ingresa los 9 dígitos del teléfono de emergencia sin espacios.');
    check('dj-place', textPattern.test(dj.lugar_firma), 'Indica el lugar de la declaración.');
    check('dj-date', dj.fecha_firma === limaDate(), 'Vuelve a abrir la declaración para actualizar la fecha.');
    return errors[0] || (draw ? '' : 'Espera a que se cargue el documento para aceptar.');
  }

  function render() {
    const data = person();
    el('dj-participant').textContent = [
      [data.nombres, data.apellidos].join(' ').trim() || 'Nombre pendiente',
      'DNI ' + (data.documento || 'pendiente'), data.edad ? data.edad + ' años' : 'Edad pendiente'
    ].join(' · ') + (data.celular ? ' · Cel. ' + data.celular : '');
    draw?.(data, declaration());
    const message = validationMessage();
    if (invalidParticipant()) el('dj-participant').textContent += ' · ' + message;
    accept.disabled = Boolean(message);
    notice.toggleAttribute('data-ready', accept.checked);
    notice.textContent = message || (accept.checked ? 'Declaración aceptada.' : 'Lee el documento y marca la casilla para continuar.');
  }

  async function load(template) {
    const id = ++loadId;
    draw = null;
    loadedTemplate = null;
    const canvas = document.createElement('canvas');
    canvas.id = 'dj-values';
    canvas.setAttribute('aria-hidden', 'true');
    el('dj-values').replaceWith(canvas);
    page.src = template.preview;
    stamp.src = stampUrl;
    el('dj-loading').textContent = 'Preparando la declaración…';
    try {
      const [preview] = await Promise.all([createPreview(canvas, template), page.decode(), stamp.decode()]);
      if (id !== loadId) return;
      loadedTemplate = template;
      draw = preview;
      el('dj-loading').textContent = '';
      render();
    } catch {
      if (id !== loadId) return;
      el('dj-loading').textContent = 'No se pudo cargar la declaración. Cierra esta ventana y vuelve a abrirla para reintentar.';
    }
  }

  function open() {
    const minor = junior();
    const template = templateFor(category.value);
    if (!ready()) resetConsent();
    el('dj-details').open = false;
    dialog.toggleAttribute('data-libre', !minor);
    el('dj-guardian').hidden = el('dj-guardian').disabled = !minor;
    el('dj-title').textContent = minor ? 'Declaración jurada de autorización' : 'Declaración jurada de participación';
    el('dj-category').textContent = minor ? 'Infantil y Juvenil Libre · 10 a 16 años'
      : category.selectedOptions[0].textContent + ' · Desde los 17 años';
    el('dj-edit').textContent = minor ? 'Editar datos del menor' : 'Editar mis datos';
    el('dj-original').href = template.pdf;
    page.alt = el('dj-title').textContent + '. Consulta el PDF original para leer todos los compromisos.';
    stamp.alt = minor ? 'Sello de aceptación del responsable' : 'Sello de aceptación del participante';
    el('dj-consent-text').textContent = minor
      ? 'Declaro bajo juramento que soy mayor de edad y que puedo representar al menor. He leído y acepto los términos de la declaración jurada, confirmo que los datos son verídicos y autorizo su participación en la carrera.'
      : 'Declaro bajo juramento que mis datos son verídicos. He leído y acepto la declaración de salud y responsabilidad, las bases de la carrera y las condiciones de participación.';
    el('dj-help').textContent = 'La declaración se enviará con la inscripción y el voucher. ' +
      (minor ? 'La tarifa es de S/ 25 por menor.' : 'La tarifa de preventa es de S/ 35.');
    el('dj-date').value = limaDate();
    dialog.showModal();
    form.scrollTop = dialog.querySelector('.dj-layout').scrollTop = scroll.scrollTop = scroll.scrollLeft = 0;
    if (loadedTemplate !== template) load(template);
    render();
  }

  el('dj-open').onclick = open;
  el('dj-close').onclick = () => dialog.close();
  el('dj-edit').onclick = () => {
    dialog.close();
    main.elements[invalidParticipant() || 'nombres'].focus();
  };
  dialog.addEventListener('close', () => {
    if (!ready()) resetConsent();
    sync();
  });
  el('dj-zoom').onclick = event => {
    const expanded = scroll.classList.toggle('expanded');
    event.currentTarget.textContent = expanded ? 'Ajustar' : 'Ampliar';
    event.currentTarget.setAttribute('aria-pressed', String(expanded));
  };
  el('dj-copy').onclick = async () => {
    try {
      await downloadDeclaration(person(), declaration());
    } catch {
      notice.textContent = 'No se pudo descargar la copia. Inténtalo de nuevo.';
    }
  };
  form.addEventListener('input', event => {
    if (event.target === accept) return;
    resetConsent();
    render();
  });
  accept.onchange = async () => {
    if (!accept.checked || validationMessage() || el('dj-date').value !== limaDate()) {
      resetConsent();
      el('dj-date').value = limaDate();
      render();
      return;
    }
    render();
    stamp.hidden = false;
    scroll.scrollTop = scroll.scrollHeight;
    scroll.scrollLeft = (scroll.scrollWidth - scroll.clientWidth) / 2;
    animation = animateStamp(stamp);
    if (animation) {
      try { await animation.finished; } catch { return; }
    }
    if (!accept.checked) return;
    confirm.disabled = false;
    el('dj-copy').disabled = false;
  };
  form.onsubmit = event => {
    event.preventDefault();
    if (confirm.disabled || !accept.checked || validationMessage()) return;
    if (el('dj-date').value !== limaDate()) {
      resetConsent();
      el('dj-date').value = limaDate();
      render();
      return;
    }
    approved = snapshot();
    dialog.close();
    sync();
    el('dj-open').focus();
  };
  main.addEventListener('input', event => {
    if (!identity.includes(event.target.name) && event.target.name !== 'celular') return;
    resetConsent();
    sync();
  });
  function reset() {
    loadId++;
    form.reset();
    el('dj-guardian').disabled = !junior();
    resetConsent();
    sync();
  }
  category.addEventListener('change', () => {
    reset();
    if (category.value && !invalidParticipant()) open();
  });
  function appendTo(data) {
    if (!ready()) {
      open();
      return false;
    }
    for (const [key, value] of Object.entries(declaration())) data.set(key, value);
    return true;
  }
  return { sync, reset, appendTo };
}
