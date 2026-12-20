(() => {
  const button = document.querySelector('.visitor-toggle');
  const badge = document.getElementById('visitor-badge');
  const status = document.getElementById('visitor-status');
  const count = document.getElementById('visitor-count');
  const fields = ['online', 'today', 'total'].map(key => ({
    key, field: document.getElementById('visitor-' + key)
  }));
  const format = new Intl.NumberFormat('es-PE');
  const compact = new Intl.NumberFormat('es-PE', { notation: 'compact', maximumFractionDigits: 1 });
  const storageKey = 'umsha:visitor-id';
  const activityKey = 'umsha:last-activity';
  const heartbeatMs = 40000;
  const refreshMs = 15000;
  const limaDate = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima' });
  const isWeb = location.protocol === 'https:' || location.protocol === 'http:';
  let heartbeatTimer, refreshTimer, pendingVisit, reading = false;
  let visitorId, lastActivity = 0;

  // Un solo identificador aleatorio por navegador, compartido entre pestañas.
  function getVisitorId() {
    if (visitorId) return visitorId;
    const id = crypto.randomUUID();
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) return saved;
      localStorage.setItem(storageKey, id);
    } catch {
      // Si el almacenamiento está bloqueado, el identificador dura hasta la recarga.
    }
    return id;
  }

  async function recordVisit() {
    if (document.hidden || !navigator.onLine) return;
    visitorId = getVisitorId();
    const now = Date.now();
    try {
      lastActivity = Number(localStorage.getItem(activityKey)) || 0;
    } catch { /* Se conserva la hora de esta pestaña. */ }
    // Reutilizar el último envío correcto en otras pestañas y al recargar.
    const age = now - lastActivity;
    if (age >= 0 && age < heartbeatMs && limaDate.format(now) === limaDate.format(lastActivity)) {
      return heartbeatMs - age;
    }
    const response = await request({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: visitorId })
    });
    if (response.status !== 204) throw new Error('Actividad sin confirmar');
    lastActivity = now;
    try { localStorage.setItem(activityKey, String(now)); } catch { /* Solo en memoria. */ }
    return heartbeatMs;
  }

  async function request(options = {}) {
    const response = await fetch('/api/visitors', {
      ...options,
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'origin',
      signal: AbortSignal.timeout(6000)
    });
    if (!response.ok) throw new Error('Contador no disponible');
    return response;
  }

  function heartbeat() {
    if (document.hidden || !navigator.onLine || pendingVisit) return;
    const visit = navigator.locks
      ? navigator.locks.request(storageKey, { ifAvailable: true }, lock => lock ? recordVisit() : 1000 + Math.random() * 500)
      : recordVisit();
    pendingVisit = visit.catch(() => 15000).then(delay => {
      pendingVisit = null;
      if (!document.hidden && navigator.onLine) heartbeatTimer = setTimeout(heartbeat, delay || heartbeatMs);
    });
  }

  function showStatus(message) {
    count.hidden = true;
    status.textContent = message;
    status.hidden = false;
  }

  async function refresh() {
    if (badge.hidden || document.hidden || !navigator.onLine || reading) return;
    if (!isWeb) return showStatus('Disponible en la web');
    reading = true;
    try {
      await pendingVisit;
      if (badge.hidden || document.hidden || !navigator.onLine) return;
      const stats = await (await request()).json();
      if (badge.hidden || document.hidden || !navigator.onLine) return;
      if (!fields.every(({ key }) => Number.isSafeInteger(stats[key]) && stats[key] >= 0)) {
        throw new Error('Estadísticas no válidas');
      }
      for (const { key, field } of fields) {
        const value = stats[key];
        const text = (value < 1000000 ? format : compact).format(value);
        if (field.textContent !== text) field.textContent = text;
      }
      status.hidden = true;
      count.hidden = false;
    } catch {
      if (!badge.hidden && !document.hidden) showStatus(navigator.onLine ? 'Sin datos' : 'Sin conexión');
    } finally {
      reading = false;
    }
  }

  function updatePanel() {
    clearInterval(refreshTimer);
    if (badge.hidden || document.hidden) return;
    if (!navigator.onLine) return showStatus('Sin conexión');
    showStatus('Consultando…');
    refresh();
    if (isWeb) refreshTimer = setInterval(refresh, refreshMs);
  }

  function expand(open) {
    badge.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? 'Ocultar estadísticas de visitantes' : 'Mostrar estadísticas de visitantes');
    if (open) {
      button.setAttribute('aria-describedby', badge.id);
      button.title = 'En línea durante el último minuto · Hoy desde las 00:00 de Lima · Total acumulado';
    } else {
      button.removeAttribute('aria-describedby');
      button.removeAttribute('title');
    }
    updatePanel();
  }

  function trackVisibility() {
    clearTimeout(heartbeatTimer);
    if (isWeb) heartbeat();
    updatePanel();
  }

  button.hidden = false;
  button.addEventListener('click', () => expand(badge.hidden));
  document.addEventListener('click', event => {
    if (!badge.hidden && !button.contains(event.target)) expand(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !badge.hidden) expand(false);
  });
  document.addEventListener('visibilitychange', trackVisibility);
  window.addEventListener('online', trackVisibility);
  window.addEventListener('offline', trackVisibility);
  trackVisibility();
})();
