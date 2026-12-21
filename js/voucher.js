(() => {
  const form = document.getElementById('voucher-form');
  const fileInput = document.getElementById('voucher-file');
  const button = document.getElementById('voucher-submit');
  const feedback = document.getElementById('voucher-feedback');
  const code = document.getElementById('voucher-code');
  const api = '/api/vouchers';
  let widget, challenge;
  let sending = false;

  function updateButton(token) {
    challenge = token;
    button.disabled = sending || !challenge;
  }

  async function setup() {
    feedback.textContent = 'Cargando verificación…';
    try {
      const response = await fetch(api);
      if (!response.ok) throw new Error();
      const { siteKey } = await response.json();
      if (!siteKey) throw new Error();
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      await new Promise((resolve, reject) => {
        script.onload = resolve;
        script.onerror = reject;
        document.head.append(script);
      });
      window.turnstile.ready(() => {
        widget = window.turnstile.render('#voucher-challenge', {
          sitekey: siteKey,
          action: 'voucher_upload',
          size: 'flexible',
          callback: token => { updateButton(token); feedback.textContent = ''; },
          'expired-callback': () => updateButton(null),
          'error-callback': () => {
            updateButton(null);
            feedback.textContent = 'No se pudo completar la verificación.';
          }
        });
        feedback.textContent = '';
      });
    } catch {
      feedback.textContent = 'La carga de vouchers no está disponible en este momento.';
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const file = fileInput.files[0];
    if (sending || !challenge || !file) return;
    if (file.size > 5 * 1024 * 1024) {
      feedback.textContent = 'El archivo supera los 5 MB.';
      return;
    }
    sending = button.disabled = true;
    feedback.textContent = 'Subiendo tu voucher…';
    try {
      const response = await fetch(api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', 'X-Voucher-Challenge': challenge },
        body: file,
        signal: AbortSignal.timeout(45000)
      });
      const result = await response.json();
      if (!response.ok) {
        feedback.textContent = result.error || 'No se pudo guardar el voucher.';
        return;
      }
      if (!result.id) throw new Error();
      code.value = result.id;
      form.hidden = true;
      document.getElementById('voucher-result').hidden = false;
      document.getElementById('voucher-result-title').focus();
      feedback.textContent = 'Voucher guardado.';
    } catch {
      feedback.textContent = 'No se pudo confirmar la carga. Comprueba la conexión e inténtalo otra vez.';
    } finally {
      sending = false;
      updateButton(null);
      if (!form.hidden && widget !== undefined) window.turnstile.reset(widget);
    }
  });

  document.getElementById('voucher-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.value);
      feedback.textContent = 'Código copiado.';
    } catch {
      code.focus();
      code.select();
      feedback.textContent = 'Seleccionamos el código para que lo copies.';
    }
  });

  setup();
})();
