import { createPreview, downloadDeclaration, stampUrl } from './declaration-pdf.js';
import { ageError, juniorCategory, limaDate, namePattern, pdfVersion, textPattern, validPhone } from './registration-rules.js';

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
  let loading;
  let approved;
  let animation;
  const junior = () => category.value === juniorCategory;
  const clean = value => value.normalize('NFC').trim().replace(/ +/g, ' ');
  const child = () => Object.fromEntries(identity.map(key => [key, clean(main.elements[key].value)]));
  const declaration = () => ({
    ...Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, clean(value)])),
    version_pdf: pdfVersion
  });
  const snapshot = () => JSON.stringify([child(), declaration()]);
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
    const selected = junior();
    const complete = selected && ready();
    el('dj-summary').hidden = !selected;
    el('dj-summary').toggleAttribute('data-ready', complete);
    el('dj-state').textContent = complete ? 'Declaración aceptada. Se enviará junto con la inscripción.'
      : 'Falta la autorización del adulto responsable para enviar la inscripción.';
    el('dj-open').textContent = complete ? 'Revisar declaración' : 'Completar declaración';
    el('price-label').textContent = selected ? 'Tarifa por menor' : 'Preventa';
    el('price').textContent = selected ? 'S/ 25' : 'S/ 35';
    main.elements.monto_centimos.value = selected ? '2500' : '3500';
    el('age-rule').textContent = selected ? 'Para participar de los 10 a los 16 años se requiere la declaración jurada del adulto responsable.'
      : category.value ? 'Debes tener al menos 18 años el día de la carrera.' : defaultRule;
    updateSubmit(selected, complete);
  }

  function invalidChild() {
    const data = child();
    if (!namePattern.test(data.nombres)) return 'nombres';
    if (!namePattern.test(data.apellidos)) return 'apellidos';
    if (!/^\d{8}$/.test(data.documento)) return 'documento';
    if (ageError(data.edad, juniorCategory)) return 'edad';
    return '';
  }

  function validationMessage() {
    const missing = invalidChild();
    if (missing === 'edad') return 'Revisa la edad del menor. Debe tener entre 10 y 16 años el día de la carrera.';
    if (missing) return 'Completa los nombres, los apellidos y el DNI del menor en la inscripción.';
    const dj = declaration();
    if (!namePattern.test(dj.tutor_nombre)) return 'Ingresa los nombres y apellidos del responsable.';
    if (!/^\d{8}$/.test(dj.tutor_dni)) return 'El DNI del responsable debe tener 8 dígitos.';
    if (dj.tutor_dni === child().documento) return 'El responsable y el menor deben tener DNI distintos.';
    if (!dj.tutor_vinculo) return 'Selecciona el vínculo con el menor.';
    if (!validPhone(dj.tutor_celular)) return 'Ingresa un celular válido para el responsable.';
    if (!namePattern.test(dj.emergencia_nombre)) return 'Ingresa el nombre del contacto de emergencia.';
    if (!validPhone(dj.emergencia_telefono)) return 'Ingresa un teléfono de emergencia válido.';
    if (!textPattern.test(dj.lugar_firma)) return 'Indica el lugar de la declaración.';
    return draw ? '' : 'Espera a que se cargue el documento para aceptar.';
  }

  function render() {
    const data = child();
    el('dj-participant').textContent = [
      [data.nombres, data.apellidos].join(' ').trim() || 'Nombre pendiente',
      'DNI ' + (data.documento || 'pendiente'), data.edad ? data.edad + ' años' : 'Edad pendiente'
    ].join(' · ');
    draw?.(data, declaration());
    const message = validationMessage();
    if (invalidChild()) el('dj-participant').textContent += ' · ' + message;
    accept.disabled = Boolean(message);
    notice.toggleAttribute('data-ready', accept.checked);
    notice.textContent = message || (accept.checked ? 'Declaración aceptada por el responsable.' : 'Lee el documento y marca la casilla para continuar.');
  }

  async function load() {
    page.src = '/DJ_2/declaracion.png';
    stamp.src = stampUrl;
    el('dj-loading').textContent = 'Preparando la declaración…';
    try {
      const [preview] = await Promise.all([createPreview(el('dj-values')), page.decode(), stamp.decode()]);
      draw = preview;
      el('dj-loading').textContent = '';
      render();
    } catch {
      el('dj-loading').textContent = 'No se pudo cargar la declaración. Cierra esta ventana y vuelve a abrirla para reintentar.';
      loading = null;
    }
  }

  function open() {
    if (!ready()) resetConsent();
    el('dj-date').value = limaDate();
    dialog.showModal();
    form.scrollTop = dialog.querySelector('.dj-layout').scrollTop = scroll.scrollTop = scroll.scrollLeft = 0;
    render();
    loading ??= load();
  }

  el('dj-open').onclick = open;
  el('dj-close').onclick = () => dialog.close();
  el('dj-edit').onclick = () => {
    dialog.close();
    main.elements[invalidChild() || 'nombres'].focus();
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
      await downloadDeclaration(child(), declaration());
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
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && stamp.animate) {
      animation = stamp.animate([
        { transform: 'scale(1.8) rotate(-20deg)', opacity: 0 },
        { transform: 'scale(.9) rotate(4deg)', opacity: 1, offset: .65 },
        { transform: 'none', opacity: 1 }
      ], { duration: 450, easing: 'ease-out' });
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
    if (!identity.includes(event.target.name)) return;
    resetConsent();
    sync();
  });
  function reset() {
    form.reset();
    resetConsent();
    sync();
  }
  category.addEventListener('change', () => {
    reset();
    if (junior()) open();
  });
  function appendTo(data) {
    if (!junior()) return true;
    if (!ready()) {
      open();
      return false;
    }
    for (const [key, value] of Object.entries(declaration())) data.set(key, value);
    return true;
  }
  return { sync, reset, appendTo };
}
