(() => {
  const access = document.getElementById('acceso-administrativo');
  const dialog = document.getElementById('admin-login');
  if (typeof dialog.showModal !== 'function') return;
  const form = document.getElementById('admin-form');
  const key = document.getElementById('admin-key');
  const submit = form.querySelector('button[type="submit"]');
  const status = document.getElementById('admin-status');
  let pending;

  function reveal(expanded) {
    access.setAttribute('aria-expanded', String(expanded));
    access.setAttribute('aria-label', expanded ? 'Iniciar sesión' : 'Mostrar acceso administrativo');
    if (expanded) access.setAttribute('aria-haspopup', 'dialog');
    else access.removeAttribute('aria-haspopup');
  }

  function open() {
    if (dialog.open) return;
    dialog.showModal();
    reveal(false);
  }

  access.addEventListener('click', () => {
    if (access.getAttribute('aria-expanded') === 'true') open();
    else reveal(true);
  });
  document.addEventListener('pointerdown', event => {
    if (!access.contains(event.target)) reveal(false);
  });
  access.addEventListener('blur', () => reveal(false));
  access.addEventListener('keydown', event => {
    if (event.key === 'Escape') reveal(false);
  });
  document.getElementById('admin-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    pending?.abort();
    pending = undefined;
    form.reset();
    status.textContent = '';
    submit.disabled = false;
    access.focus({ preventScroll: true });
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (pending) return;
    if (!/^[a-f0-9]{64}$/i.test(key.value.trim())) {
      status.textContent = 'Ingresa una clave de acceso válida.';
      key.focus();
      return;
    }
    const attempt = new AbortController();
    pending = attempt;
    submit.disabled = true;
    status.textContent = 'Verificando acceso…';
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key.value.trim().toLowerCase() },
        signal: attempt.signal
      });
      if (pending !== attempt) return;
      if (response.status === 204) {
        location.assign('/admin');
        return;
      }
      status.textContent = {
        401: 'La clave de acceso no es válida.',
        429: 'Demasiados intentos. Vuelve a intentarlo más tarde.'
      }[response.status] || 'El acceso administrativo no está disponible en este momento.';
    } catch {
      if (pending === attempt) status.textContent = 'No se pudo conectar. Intenta nuevamente.';
    } finally {
      if (pending === attempt) {
        pending = undefined;
        submit.disabled = false;
      }
    }
  });
  access.hidden = false;
  if (location.hash === '#acceso-administrativo') open();
})();
