(() => {
  const form = document.getElementById('registration-form');
  const receipt = document.getElementById('receipt');
  const preview = document.getElementById('receipt-preview');
  const previewImage = document.getElementById('receipt-image');
  const receiptStatus = document.getElementById('receipt-status');
  const status = document.getElementById('registration-status');
  const submit = document.getElementById('registration-submit');
  const fieldsets = [...form.querySelectorAll('fieldset')];
  const requiredFields = [...form.querySelectorAll('[required]')];
  const maxBytes = 5 * 1024 * 1024;
  let fileCheck = 0;
  let previewUrl;
  let receiptError = '';
  let sending = false;

  const missing = {
    'given-name': 'Ingresa tus nombres.',
    'family-name': 'Ingresa tus apellidos.',
    dni: 'Ingresa tu DNI.',
    'birth-date': 'Ingresa tu fecha de nacimiento.',
    category: 'Selecciona una categoría.',
    origin: 'Ingresa tu lugar de procedencia.',
    phone: 'Ingresa tu número de celular.',
    amount: 'Selecciona el monto pagado.',
    'payment-method': 'Selecciona el método de pago.',
    receipt: 'Selecciona la imagen de tu voucher.',
    terms: 'Acepta las condiciones para continuar.'
  };

  function validate(field) {
    const value = field.value.trim();
    if (field.id === 'receipt' && receiptError) return receiptError;
    if (field.validity.valueMissing || !value) return missing[field.id];
    switch (field.id) {
      case 'dni':
        return /^[0-9]{8}$/.test(value) ? '' : 'El DNI debe tener exactamente 8 dígitos.';
      case 'birth-date':
        if (field.validity.rangeUnderflow) return 'Revisa tu fecha de nacimiento.';
        return field.validity.rangeOverflow ? 'Debes tener 18 años cumplidos el día de la carrera.' : '';
      case 'phone': {
        const digits = value.replace(/\D/g, '');
        return /^\+?[\d ()-]+$/.test(value) && digits.length >= 7 && digits.length <= 15
          ? '' : 'Ingresa un número válido con 7 a 15 dígitos.';
      }
      default:
        return '';
    }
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
    preview.hidden = true;
  }

  async function fileFormat(file) {
    const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const startsWith = signature => signature.every((byte, i) => bytes[i] === byte);
    return startsWith([255, 216, 255]) || startsWith([137, 80, 78, 71, 13, 10, 26, 10]) ||
      (startsWith([82, 73, 70, 70]) && [87, 69, 66, 80].every((byte, i) => bytes[i + 8] === byte));
  }

  receipt.addEventListener('change', async () => {
    const check = ++fileCheck;
    const file = receipt.files[0];
    clearPreview();
    receiptStatus.textContent = '';
    if (!file || !file.size || file.size > maxBytes) {
      receiptError = file?.size > maxBytes ? 'El voucher supera el máximo de 5 MB.' : missing.receipt;
      showError(receipt, receiptError);
      return;
    }
    receiptError = 'Espera mientras se prepara la vista previa.';
    showError(receipt, '');
    receiptStatus.textContent = 'Preparando vista previa…';
    try {
      if (!(await fileFormat(file))) throw new Error();
      if (check !== fileCheck) return;
      previewUrl = URL.createObjectURL(file);
      previewImage.src = previewUrl;
      await previewImage.decode();
      if (check !== fileCheck) return;
      receiptError = '';
      showError(receipt, '');
      document.getElementById('receipt-name').textContent = file.name;
      preview.hidden = false;
      receiptStatus.textContent = 'Voucher listo para revisar.';
    } catch {
      if (check !== fileCheck) return;
      clearPreview();
      receiptStatus.textContent = '';
      receiptError = 'Selecciona una imagen JPG, PNG o WebP que se pueda abrir.';
      showError(receipt, receiptError);
    }
  });

  document.getElementById('receipt-remove').addEventListener('click', () => {
    fileCheck++;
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

  form.addEventListener('input', () => {
    status.textContent = '';
    delete status.dataset.success;
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending) return;
    delete status.dataset.success;
    let firstInvalid;
    for (const field of requiredFields) {
      const message = validate(field);
      showError(field, message);
      if (message && !firstInvalid) firstInvalid = field;
    }
    if (firstInvalid) {
      status.textContent = 'Revisa los campos marcados.';
      firstInvalid.focus();
      return;
    }
    const data = new FormData(form);
    sending = true;
    submit.disabled = true;
    submit.textContent = 'Procesando inscripción…';
    status.textContent = 'Enviando tus datos y el voucher…';
    fieldsets.forEach(fieldset => { fieldset.disabled = true; });
    let invalid;
    try {
      const response = await fetch(form.action, { method: 'POST', body: data });
      const result = await response.json().catch(() => null);
      if (response.status === 201 && result?.estado === 'PENDIENTE' &&
          /^[0-9a-f-]{36}$/i.test(result.id)) {
        form.reset();
        fileCheck++;
        receiptError = '';
        receiptStatus.textContent = '';
        clearPreview();
        status.dataset.success = 'true';
        status.textContent = 'Inscripción recibida. Tu pago está pendiente de validación. Código: ' + result.id;
      } else if (!response.ok && typeof result?.error === 'string') {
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
      status.textContent = 'No se pudo confirmar el envío. Revisa tu conexión e inténtalo de nuevo.';
    } finally {
      fieldsets.forEach(fieldset => { fieldset.disabled = false; });
      submit.disabled = false;
      submit.textContent = 'Inscribirme';
      sending = false;
    }
    (invalid || status).focus();
  });

  form.noValidate = true;
  submit.disabled = false;
})();
