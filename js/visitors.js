(() => {
  const button = document.querySelector('.visitor-toggle');
  const badge = document.getElementById('visitor-badge');
  const count = document.getElementById('visitor-count');
  const key = 'renan_fullstack23_umsharunfest_rioja_2027';
  const marker = 'visited:' + key;
  const format = new Intl.NumberFormat('es-PE');

  async function requestTotal(action) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch(`https://countapi.mileshilliard.com/api/v1/${action}/${key}`, {
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller.signal
      });
      const data = await response.json();
      if (action === 'get' && response.status === 404 && data.error === 'Key not found') return 0;
      const value = typeof data.value === 'string' && /^\d+$/.test(data.value) ? Number(data.value) : data.value;
      if (!response.ok || !Number.isSafeInteger(value) || value < 0) {
        throw new Error('Respuesta de visitas no válida');
      }
      return value;
    } finally {
      clearTimeout(timeout);
    }
  }

  // Solo la primera carga en el sitio publicado suma al total compartido.
  async function registerVisit() {
    if (localStorage.getItem(marker)) return;
    await requestTotal('hit');
    localStorage.setItem(marker, '1');
  }

  async function recordOnce() {
    if (location.hostname !== 'renan-fullstack23.github.io') return;
    // Serializar la primera visita si se abren varias pestañas a la vez.
    if (navigator.locks) return navigator.locks.request(marker, registerVisit);
    return registerVisit();
  }

  // Sin acceso al almacenamiento o a la red, todavía se puede consultar el total.
  const registration = recordOnce().catch(() => undefined);
  let reading = false;
  async function showTotal() {
    if (reading) return;
    reading = true;
    count.textContent = '…';
    try {
      await registration;
      const total = await requestTotal('get');
      count.textContent = format.format(total);
    } catch {
      count.textContent = 'Sin datos';
    } finally {
      reading = false;
    }
  }

  function expand(open) {
    badge.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? 'Ocultar visitantes únicos estimados' : 'Mostrar visitantes únicos estimados');
    if (open) {
      button.setAttribute('aria-describedby', count.id);
      showTotal();
    } else {
      button.removeAttribute('aria-describedby');
    }
  }

  button.hidden = false;
  button.addEventListener('click', () => expand(badge.hidden));
  document.addEventListener('click', event => {
    if (!badge.hidden && !button.contains(event.target)) expand(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !badge.hidden) expand(false);
  });
})();
