import { newRegistrationToken, openRegistrationDraft } from './registration-draft.js?v=2';
import { initDeclaration } from './declaration.js?v=5';
import { ageError, juniorCategory, namePattern, textPattern } from './registration-rules.js?v=2';

(async () => {
  const form = document.getElementById('registration-form');
  const receipt = document.getElementById('receipt');
  const preview = document.getElementById('receipt-preview');
  const previewImage = document.getElementById('receipt-image');
  const receiptStatus = document.getElementById('receipt-status');
  const status = document.getElementById('registration-status');
  const submit = document.getElementById('registration-submit');
  const unavailable = document.getElementById('junior-unavailable');
  const retry = document.getElementById('retry-junior');
  const fieldsets = [...form.querySelectorAll('fieldset')];
  const steps = [...form.querySelectorAll('[data-step]')];
  const progress = [...document.querySelectorAll('.registration-steps button')];
  const content = document.getElementById('registration-content');
  const success = document.getElementById('registration-success');
  const totals = document.querySelectorAll('[data-total]');
  const requiredFields = [...form.querySelectorAll('[required]')];
  const draftFields = [...form.querySelectorAll('select, input:not([type="hidden"]):not([type="file"])')];
  const observedValues = new Map();
  const draftStatus = document.getElementById('registration-draft-status');
  const maxBytes = 5 * 1024 * 1024;
  let draft;
  let submissionToken = newRegistrationToken();
  let selectedVoucher;
  let fileCheck = 0;
  let previewUrl;
  let receiptError = '';
  let sending = false;
  let availabilityRequest;
  let step = 0;
  let declarationReady = false;
  const declaration = initDeclaration(form, (selected, ready) => {
    declarationReady = ready;
    updateChecks();
    updateTotal();
    if (sending) return;
    submit.disabled = selected && (!ready || !unavailable.hidden);
    submit.textContent = selected ? 'Enviar inscripción y declaración' : 'Inscribirme';
  });

  function updateTotal() {
    const age = form.elements.edad.value;
    const selected = form.elements.categoria.value;
    const amount = selected && !ageError(age, selected) ? Number(form.elements.monto_centimos.value) / 100
      : ageError(age, '') ? null : Number(age) < 17 ? 25 : 35;
    for (const total of totals) total.textContent = amount ? 'S/ ' + amount.toFixed(2) : 'Desde S/ 25.00';
  }

  function updateCategoryOptions() {
    const { edad, categoria } = form.elements;
    for (const option of categoria.options) {
      option.disabled = Boolean(option.value && ageError(edad.value, option.value));
    }
    // Esperar a que termine de escribir una edad válida antes de descartar su selección.
    if (ageError(edad.value, '') || !categoria.value || !categoria.selectedOptions[0].disabled) return;
    categoria.value = '';
    showError(categoria, '');
    declaration.reset();
    saveChanges([categoria]);
  }

  function showStep(next, focus = true) {
    if (next === 0 || next === 1) updateCategoryOptions();
    step = next;
    steps.forEach((panel, i) => {
      panel.hidden = i !== step;
      if (i === step) progress[i].setAttribute('aria-current', 'step');
      else progress[i].removeAttribute('aria-current');
      progress[i].classList.toggle('completed', i < step);
    });
    updateChecks();
    status.textContent = '';
    if (step === 1 && form.elements.categoria.value) showError(form.elements.categoria, validate(form.elements.categoria));
    content.scrollTop = form.parentElement.scrollTop = 0;
    if (focus) steps[step].querySelector('h2').focus({ preventScroll: true });
  }

  function focusField(field) {
    const panel = steps.indexOf(field.closest('[data-step]'));
    if (panel >= 0 && panel !== step) showStep(panel, false);
    field.focus();
    field.scrollIntoView({ block: 'center', behavior: 'instant' });
  }

  function checkFields(fields) {
    let invalid;
    for (const field of fields) {
      const message = validate(field);
      showError(field, message);
      if (message && !invalid) invalid = field;
    }
    if (invalid) {
      focusField(invalid);
      status.textContent = 'Revisa los campos marcados.';
    }
    return !invalid;
  }

  function advance() {
    if (sending || steps[step].disabled || step === steps.length - 1) return;
    if (!checkFields(steps[step].querySelectorAll('[required], #club'))) return;
    if (step === 1) {
      declaration.sync();
      if (!declarationReady) {
        document.getElementById('dj-open').click();
        return;
      }
    }
    showStep(step + 1);
  }

  progress.forEach((button, i) => button.addEventListener('click', () => {
    if (sending || steps[step].disabled) return;
    if (i < step) showStep(i);
    else if (i === step + 1) advance();
  }));
  form.querySelectorAll('[data-next]').forEach(button => button.addEventListener('click', advance));
  form.querySelectorAll('[data-back]').forEach(button => button.addEventListener('click', () => showStep(step - 1)));
  document.getElementById('dj-edit').addEventListener('click', () => showStep(0, false), true);
  form.addEventListener('keydown', event => {
    if (step === 0 && event.key === 'Enter' && !event.isComposing && event.target.matches('input')) {
      event.preventDefault();
      advance();
    }
  });

  function showSuccess(result) {
    const order = document.getElementById('registration-order');
    order.hidden = !result.numero_orden;
    order.textContent = result.numero_orden ? 'N.º de orden ' + result.numero_orden : '';
    document.getElementById('registration-code').textContent = result.id;
    const warning = document.getElementById('success-warning');
    warning.textContent = draftStatus.textContent;
    warning.hidden = !warning.textContent;
    content.hidden = true;
    success.hidden = false;
    success.scrollTop = 0;
    document.getElementById('success-title').focus({ preventScroll: true });
    document.dispatchEvent(new Event('registration-complete'));
  }

  document.getElementById('register-another').addEventListener('click', () => {
    success.hidden = true;
    content.hidden = false;
    document.getElementById('registration-code').textContent = '';
    document.getElementById('registration-order').textContent = '';
    if (draft) draftStatus.textContent = 'Tu avance se guarda en este navegador hasta enviar la inscripción.';
    showStep(0);
    document.dispatchEvent(new Event('registration-restart'));
  });

  function showUnavailable(blocked, message = '') {
    unavailable.hidden = !blocked;
    document.getElementById('unavailable-message').textContent = message ||
      'La inscripción de esta categoría no está disponible en este momento. Espera antes de pagar. Si ya pagaste, conserva tu voucher.';
    document.getElementById('payment-card').hidden = blocked;
    declaration.sync();
  }

  // Comprobar la D1 antes del pago sin enviar la identidad del participante.
  async function checkAvailability() {
    availabilityRequest?.abort();
    const category = form.elements.categoria.value;
    if (!category) {
      showUnavailable(false);
      return;
    }
    const junior = category === juniorCategory;
    const age17 = !junior && form.elements.edad.value === '17';
    const request = new AbortController();
    availabilityRequest = request;
    retry.disabled = true;
    showUnavailable(true, 'Comprobando la disponibilidad de inscripciones…');
    try {
      const response = await fetch(form.action + '?registro=' + (junior ? 'menores' : 'adultos'),
        { signal: request.signal, cache: 'no-store' });
      const result = await response.json();
      if (request.signal.aborted) return;
      if (age17 && result.edad_minima === 18) {
        showUnavailable(true, 'El registro de participantes de 17 años está pendiente de habilitación. Espera antes de pagar.');
      } else {
        if (result.disponible && !unavailable.hidden) status.textContent = '';
        showUnavailable(!result.disponible);
      }
    } catch {
      if (!request.signal.aborted) showUnavailable(true, 'No pudimos verificar la inscripción. Comprueba tu conexión y vuelve a intentarlo antes de pagar.');
    } finally {
      if (!request.signal.aborted) retry.disabled = false;
    }
  }
  retry.addEventListener('click', checkAvailability);
  form.elements.edad.addEventListener('input', updateCategoryOptions);
  form.elements.edad.addEventListener('change', checkAvailability);

  const missing = {
    'given-name': 'Ingresa tus nombres.',
    'family-name': 'Ingresa tus apellidos.',
    dni: 'Ingresa tu DNI.',
    age: 'Ingresa tu edad al día de la carrera.',
    category: 'Selecciona una categoría.',
    origin: 'Ingresa tu lugar de procedencia.',
    phone: 'Ingresa tu número de celular.',
    receipt: 'Selecciona la imagen de tu voucher.',
    terms: 'Acepta las condiciones para continuar.'
  };

  function validate(field) {
    const value = field.value.trim();
    if (field === receipt) return receiptError || (selectedVoucher ? '' : missing.receipt);
    if (field.validity.valueMissing || !value) return field.required ? missing[field.id] : '';
    switch (field.id) {
      case 'given-name':
      case 'family-name':
        return namePattern.test(value.normalize('NFC').replace(/ +/g, ' ')) ? '' : 'Revisa el nombre o apellido.';
      case 'dni':
        return /^[0-9]{8}$/.test(field.value) ? '' : 'El DNI debe tener exactamente 8 dígitos.';
      case 'age':
        return ageError(value, '');
      case 'category':
        return ageError(form.elements.edad.value, value) ? 'Esta categoría no corresponde a tu edad. Elige otra categoría o vuelve para corregir tu edad.' : '';
      case 'phone':
        return /^[0-9]{9}$/.test(field.value) ? '' : 'Ingresa 9 dígitos sin espacios ni prefijo.';
      case 'origin':
      case 'club':
        return textPattern.test(value.normalize('NFC')) ? '' : 'Revisa el texto de este campo.';
      default:
        return '';
    }
  }

  function updateChecks() {
    const identity = [...steps[0].querySelectorAll('.registration-field input')];
    const category = form.elements.categoria;
    for (const field of [...identity, category]) {
      field.closest('.registration-field').toggleAttribute('data-valid', Boolean(field.value.trim() && !validate(field)));
    }
    const identityReady = identity.every(field => !validate(field));
    const paymentReady = identityReady && declarationReady && !validate(category);
    progress[1].disabled = step === 0 && !identityReady;
    progress[2].disabled = !paymentReady;
    steps[1].querySelector('[data-next]').disabled = !paymentReady;
  }

  function showError(field, message) {
    const error = document.getElementById(field.id + '-error');
    error.textContent = message;
    error.hidden = !message;
    if (message) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  }

  function clearPreview() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
    previewImage.removeAttribute('src');
    document.getElementById('receipt-name').textContent = '';
    preview.hidden = true;
  }

  async function normalizeVoucher(file) {
    const url = URL.createObjectURL(file);
    const image = new Image();
    const canvas = document.createElement('canvas');
    try {
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
        image.src = url;
      });
      const w = image.naturalWidth;
      const h = image.naturalHeight;
      if (!w || !h) throw new Error();
      let scale = Math.min(1, 4096 / Math.max(w, h), Math.sqrt(10000000 / (w * h)));
      for (const quality of [.94, .85, .78, .75]) {
        canvas.width = Math.max(1, Math.floor(w * scale));
        canvas.height = Math.max(1, Math.floor(h * scale));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (blob?.size && blob.size <= maxBytes && blob.type === 'image/jpeg') {
          return blob;
        }
        scale *= .8;
      }
      throw new Error();
    } finally {
      URL.revokeObjectURL(url);
      canvas.width = canvas.height = 0;
    }
  }

  function draftUnavailable() {
    draftStatus.dataset.warning = '';
    draftStatus.textContent = 'El borrador no se pudo guardar en este navegador. Puedes enviar la inscripción desde esta pestaña.';
  }

  function saveDraft(changes) {
    return draft?.save(changes).catch(draftUnavailable);
  }

  async function prepareReceipt(file, restoring = false) {
    const check = ++fileCheck;
    selectedVoucher = null;
    clearPreview();
    receiptStatus.textContent = '';
    if (!file?.size) {
      receiptError = missing.receipt;
      showError(receipt, receiptError);
      return;
    }
    receiptError = 'Espera mientras se prepara la vista previa.';
    showError(receipt, '');
    receiptStatus.textContent = 'Preparando vista previa…';
    try {
      const voucher = restoring && file.type === 'image/jpeg' && file.size <= maxBytes
        ? file : await normalizeVoucher(file);
      if (check !== fileCheck) return;
      previewUrl = URL.createObjectURL(voucher);
      previewImage.src = previewUrl;
      selectedVoucher = voucher;
      receiptError = '';
      showError(receipt, '');
      document.getElementById('receipt-name').textContent = file.name || 'voucher.jpg';
      preview.hidden = false;
      receiptStatus.textContent = restoring ? 'Voucher recuperado del borrador.' : 'Voucher listo para revisar.';
      // La copia local es opcional y no bloquea la vista previa ni el envío.
      if (!restoring && draft) {
        voucher.arrayBuffer().then(bytes => {
          if (check === fileCheck) saveDraft({ voucher: bytes });
        }).catch(draftUnavailable);
      }
    } catch {
      if (check !== fileCheck) return;
      clearPreview();
      receiptStatus.textContent = '';
      receiptError = 'No se pudo procesar la imagen. Prueba con una captura de pantalla o una copia en JPG o PNG.';
      showError(receipt, receiptError);
    }
  }

  receipt.addEventListener('change', () => {
    saveDraft({ voucher: null });
    prepareReceipt(receipt.files[0]);
  });

  document.getElementById('receipt-remove').addEventListener('click', () => {
    fileCheck++;
    selectedVoucher = null;
    saveDraft({ voucher: null });
    receipt.value = '';
    receiptError = '';
    clearPreview();
    receiptStatus.textContent = 'Voucher eliminado de la vista previa.';
    showError(receipt, '');
    status.textContent = '';
    receipt.focus();
  });

  for (const field of requiredFields) {
    if (field === receipt) continue;
    field.addEventListener('blur', () => {
      if (field.value && (field.type !== 'checkbox' || field.checked)) showError(field, validate(field));
    });
    field.addEventListener('input', () => {
      if (field.hasAttribute('aria-invalid')) showError(field, validate(field));
    });
  }
  const club = form.elements.namedItem('team');
  club.addEventListener('input', () => showError(club, ''));
  form.elements.categoria.addEventListener('change', () => {
    showError(form.elements.categoria, validate(form.elements.categoria));
    checkAvailability();
  });

  function fieldValue(field) {
    return field.type === 'checkbox' ? field.checked : field.value;
  }
  function saveChanges(fields) {
    if (!draft || sending) return;
    const changes = {};
    for (const field of fields) {
      const value = fieldValue(field);
      if (value === observedValues.get(field.name)) continue;
      observedValues.set(field.name, value);
      changes[field.name] = value;
    }
    if (Object.keys(changes).length) saveDraft(changes);
  }
  const saveField = event => { if (draftFields.includes(event.target)) saveChanges([event.target]); };
  form.addEventListener('input', saveField);
  form.addEventListener('change', saveField);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveChanges(draftFields); });
  window.addEventListener('pagehide', () => saveChanges(draftFields));

  form.addEventListener('input', () => {
    updateChecks();
    status.textContent = '';
    delete status.dataset.success;
  });
  form.addEventListener('change', updateChecks);

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending || !success.hidden) return;
    if (step !== steps.length - 1) return advance();
    if (!unavailable.hidden) return;
    delete status.dataset.success;
    if (!checkFields([...requiredFields, club])) return;
    const data = new FormData(form);
    if (!declaration.appendTo(data)) return;
    data.set('voucher', selectedVoucher, 'voucher.jpg');
    sending = true;
    submit.disabled = true;
    submit.textContent = 'Procesando inscripción…';
    status.textContent = 'Enviando tus datos y el voucher…';
    status.dataset.sending = '';
    fieldsets.forEach(fieldset => { fieldset.disabled = true; });
    const upload = new AbortController();
    const uploadTimeout = setTimeout(() => upload.abort(), 60000);
    let invalid;
    try {
      const values = Object.fromEntries(draftFields.map(field => [field.name, fieldValue(field)]));
      saveDraft(values);
      const headers = { 'Idempotency-Key': submissionToken };
      const response = await fetch(form.action, { method: 'POST', body: data, headers, signal: upload.signal });
      const result = await response.json().catch(() => null);
      if (response.status === 201 && result?.estado === 'PENDIENTE' &&
          /^[0-9a-f-]{36}$/i.test(result.id)) {
        form.reset();
        declaration.reset();
        checkAvailability();
        for (const field of draftFields) observedValues.set(field.name, fieldValue(field));
        fileCheck++;
        selectedVoucher = null;
        receiptError = '';
        receiptStatus.textContent = '';
        clearPreview();
        submissionToken = newRegistrationToken();
        delete draftStatus.dataset.warning;
        draftStatus.textContent = '';
        draft?.finish(submissionToken).catch(() => {
          draft = undefined;
          draftUnavailable();
          if (!success.hidden) {
            const warning = document.getElementById('success-warning');
            warning.textContent = 'La inscripción se recibió. El navegador no pudo borrar el borrador.';
            warning.hidden = false;
          }
        });
        status.textContent = '';
        showSuccess(result);
        return;
      } else if (!response.ok && typeof result?.error === 'string') {
        if (result.codigo) {
          availabilityRequest?.abort();
          retry.disabled = false;
          showUnavailable(true, result.error);
        }
        const field = form.elements.namedItem(result.field || '');
        if (field?.id && document.getElementById(field.id + '-error')) {
          showError(field, result.error);
          invalid = field;
        }
        status.textContent = result.error;
      } else {
        throw new Error();
      }
    } catch {
      status.textContent = upload.signal.aborted
        ? 'El envío tardó demasiado. Inténtalo de nuevo desde esta pestaña. Tu voucher sigue adjunto.'
        : 'No se pudo confirmar el envío. Revisa tu conexión e inténtalo de nuevo.';
    } finally {
      clearTimeout(uploadTimeout);
      delete status.dataset.sending;
      fieldsets.forEach(fieldset => { fieldset.disabled = false; });
      sending = false;
      declaration.sync();
    }
    if (invalid) focusField(invalid);
    else status.focus();
  });

  form.noValidate = true;
  fieldsets.forEach(fieldset => { fieldset.disabled = true; });
  try {
    const saved = await openRegistrationDraft();
    draft = saved.draft;
    submissionToken = draft.token;
    for (const field of draftFields) {
      const value = saved.values[field.name];
      if (field.type === 'checkbox') field.checked = value === true;
      else if (typeof value === 'string') field.value = value;
      observedValues.set(field.name, fieldValue(field));
    }
    const stored = saved.values.voucher;
    if (stored instanceof ArrayBuffer) await prepareReceipt(new Blob([stored], { type: 'image/jpeg' }), true);
    else if (stored instanceof Blob) await prepareReceipt(stored, true);
    draftStatus.textContent = Object.keys(saved.values).length
      ? 'Recuperamos tu avance en este navegador. Puedes continuar tu inscripción.'
      : 'Tu avance y tu voucher se guardan en este navegador hasta completar la inscripción.';
  } catch {
    draftUnavailable();
  }
  fieldsets.forEach(fieldset => { fieldset.disabled = false; });
  declaration.reset();
  showStep(0, false);
  checkAvailability();
})();
