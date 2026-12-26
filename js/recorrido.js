(() => {
  // Las fotos se guardan en ImagenesApoyo/Recorrido/. Si foto queda vacía se muestra solo el texto.
  const salida = {
    nombre: 'Salida', descripcion: 'Balneario San Juan de Urifico', foto: ''
  };
  const llegada = {
    nombre: 'Llegada', descripcion: 'Balneario San Juan de Urifico', foto: ''
  };
  // Lugares destacados, ordenados automáticamente según la distancia desde la salida.
  // Si coincide con un kilómetro, puedes añadir solo la foto y conservar el resto de la ficha.
  const lugares = [
    // { km: 1.5, nombre: 'Nombre del lugar', descripcion: 'Breve descripción.', foto: 'lugar.webp', alt: 'Descripción de la foto' },
  ];

  const map = document.querySelector('.course-map');
  const stage = map.querySelector('.course-stage');
  const svg = map.querySelector('.course-track');
  const background = svg.querySelector('image');
  const path = svg.querySelector('#course-path');
  const distance = path.getTotalLength() / 1000;
  const markers = map.querySelector('.course-points');
  const details = map.querySelector('.course-stop');
  const title = details.querySelector('.stop-title');
  const description = details.querySelector('.stop-description');
  const kmLabel = details.querySelector('.stop-km');
  const photo = details.querySelector('.stop-photo');
  const controls = map.querySelector('.course-controls');
  const [previous, next] = controls.querySelectorAll('button');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = matchMedia('(max-width: 660px)');
  const formatKm = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });

  // Referencias de las vías de OpenStreetMap. Altitud y ascenso acumulado estimados del GPX.
  const kmPoints = [
    ['Ctra. Fernando Belaúnde Terry', 824, 11],
    ['Jirón Raymondi', 829, 20],
    ['Jirón Venecia', 831, 23],
    ['Jirón Venecia', 846, 43, 'El tramo celeste señala el retorno de unos 140 m por el jirón Arica.'],
    ['Jirón Arica', 843, 51]
  ];
  const stops = new Map();
  kmPoints.forEach(([nombre, altitude, ascent, note], i) => {
    stops.set(i + 1, {
      km: i + 1, nombre, note,
      descripcion: 'Altitud aprox. ' + altitude + ' m · Ascenso acumulado ' + ascent + ' m.'
    });
  });
  for (const place of lugares) {
    if (place.km > 0 && place.km < distance) {
      stops.set(place.km, { ...stops.get(place.km), ...place, destacado: true });
    }
  }
  const points = [
    { ...salida, km: 0 },
    ...[...stops.values()].sort((a, b) => a.km - b.km),
    { ...llegada, km: Math.round(distance * 10) / 10 }
  ];
  let current = -1;

  photo.addEventListener('load', () => { photo.hidden = false; });
  photo.addEventListener('error', () => { photo.hidden = true; });

  function select(index, center = false) {
    if (center && level) moveTo(level, positions[index]);
    if (index === current) return;
    panCenter = null;
    const point = points[index];
    stage.classList.toggle('show-return', point.km === 4);
    markers.children[current]?.setAttribute('aria-pressed', 'false');
    markers.children[index].setAttribute('aria-pressed', 'true');
    kmLabel.textContent = 'KM ' + formatKm.format(point.km);
    title.textContent = point.nombre;
    description.textContent = [point.descripcion, point.note].filter(Boolean).join(' ');
    photo.hidden = true;
    if (point.foto) {
      photo.alt = point.alt || '';
      photo.src = 'ImagenesApoyo/Recorrido/' + point.foto;
    } else {
      photo.removeAttribute('src');
    }
    if (current !== -1 && !reduced.matches) {
      title.parentElement.animate([{ opacity: .45, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], 200);
    }
    current = index;
  }

  points.forEach((point, index) => {
    const button = document.createElement('button');
    const endpoint = index === 0 || index === points.length - 1;
    button.type = 'button';
    button.className = 'course-marker';
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-controls', details.id);
    button.setAttribute('aria-label', 'Kilómetro ' + formatKm.format(point.km) + ', ' + point.nombre);
    const label = document.createElement('span');
    label.textContent = endpoint ? point.nombre : formatKm.format(point.km);
    if (endpoint) button.classList.add(index === 0 ? 'is-start' : 'is-finish');
    if (point.destacado) button.classList.add('is-place');
    button.append(label);
    button.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse' && !drag && !animation) select(index);
    });
    button.addEventListener('focus', () => {
      if (button.matches(':focus-visible')) select(index, true);
    });
    button.addEventListener('click', () => select(index, true));
    markers.append(button);
  });

  // Las flechas siguen el sentido del GPX.
  const arrows = map.querySelector('.course-arrows');
  for (const metres of [230, 1340, 2450, 3500, 4720, 5630]) {
    const a = path.getPointAtLength(metres);
    const b = path.getPointAtLength(metres + 5);
    const angle = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
    const arrow = document.createElementNS(svg.namespaceURI, 'path');
    arrow.setAttribute('d', 'M-26-23 27 0-26 23-15 0Z');
    arrow.style.transform = 'translate(' + a.x + 'px,' + a.y + 'px) rotate(' + angle + 'deg) scale(var(--arrow-scale, 1))';
    arrows.append(arrow);
  }

  // El GPX y el fondo usan metros y tienen el norte arriba. Las dos fichas
  // del balneario comparten la posición de la salida.
  const positions = points.map(({ km }, i) => path.getPointAtLength(i === points.length - 1 ? 0 : km * 1000));
  const desktop = DOMRect.fromRect(svg.viewBox.baseVal);
  const phone = new DOMRect(3300, 2500, 2700, 2740);
  const scales = [1, 1.55, 2.3, 3.4];
  const [zoomIn, zoomOut] = map.querySelectorAll('.map-zoom button');
  const reset = map.querySelector('.map-fit');
  const theme = map.querySelector('.map-theme');
  const source = background.getAttribute('href');
  let bounds, frame, animation, drag, panCenter, level = 0;
  let stageWidth = stage.clientWidth;

  function sizeLabels() {
    const units = frame.width / stageWidth;
    svg.style.setProperty('--map-text-size', Math.min(72, units * 11.5) + 'px');
    svg.style.setProperty('--arrow-scale', Math.min(2, units * .26));
  }

  function render(x, y, width) {
    const height = width * bounds.height / bounds.width;
    const left = Math.max(bounds.x, Math.min(x, bounds.right - width));
    const top = Math.max(bounds.y, Math.min(y, bounds.bottom - height));
    const resized = frame?.width !== width;
    frame = new DOMRect(left, top, width, height);
    if (resized) sizeLabels();
    svg.setAttribute('viewBox', [left, top, width, height].join(' '));
    positions.forEach((position, i) => {
      markers.children[i].style.left = (position.x - left) * 100 / width + '%';
      markers.children[i].style.top = (position.y - top) * 100 / height + '%';
    });
  }

  function moveTo(nextLevel, center, smooth = true) {
    cancelAnimationFrame(animation);
    animation = null;
    panCenter = null;
    level = nextLevel;
    zoomIn.disabled = level === scales.length - 1;
    zoomOut.disabled = level === 0;
    reset.hidden = level === 0;
    stage.dataset.zoom = level;
    const width = bounds.width / scales[level];
    const x = level ? center.x - width / 2 : bounds.x;
    const y = level ? center.y - bounds.height / scales[level] / 2 : bounds.y;
    if (!smooth || reduced.matches) return render(x, y, width);
    const from = frame;
    const start = performance.now();
    function tick(now) {
      const elapsed = Math.max(0, now - start);
      const t = 1 - (1 - Math.min(1, elapsed / 280)) ** 3;
      render(from.x + (x - from.x) * t, from.y + (y - from.y) * t, from.width + (width - from.width) * t);
      animation = t < 1 ? requestAnimationFrame(tick) : null;
    }
    animation = requestAnimationFrame(tick);
  }

  function resizeMap() {
    bounds = mobile.matches ? phone : desktop;
    moveTo(level, panCenter || positions[current], false);
  }
  function changeZoom(delta) {
    moveTo(level + delta, panCenter || positions[current]);
  }
  zoomIn.addEventListener('click', () => changeZoom(1));
  zoomOut.addEventListener('click', () => changeZoom(-1));
  reset.addEventListener('click', () => {
    moveTo(0);
    zoomIn.focus({ preventScroll: true });
  });
  theme.addEventListener('click', () => {
    const light = stage.classList.toggle('is-light');
    background.setAttribute('href', source + (light ? '#claro' : ''));
    const mode = light ? 'oscuro' : 'claro';
    theme.querySelector('b').textContent = mode;
    theme.title = 'Ver mapa ' + mode;
    theme.setAttribute('aria-label', theme.title);
  });

  // El desplazamiento de la página funciona con normalidad hasta que se amplía el mapa.
  markers.addEventListener('pointerdown', event => {
    if (!level || !event.isPrimary || event.button !== 0) return;
    cancelAnimationFrame(animation);
    animation = null;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, start: frame, units: frame.width / stage.clientWidth };
  });
  markers.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!markers.hasPointerCapture(drag.id)) {
      if (Math.hypot(dx, dy) < 5) return;
      markers.setPointerCapture(drag.id);
    }
    render(drag.start.x - dx * drag.units, drag.start.y - dy * drag.units, drag.start.width);
    panCenter = { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
  });
  function endDrag(event) {
    if (drag?.id === event.pointerId) drag = null;
  }
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  resizeMap();
  new ResizeObserver(() => {
    stageWidth = stage.clientWidth;
    sizeLabels();
  }).observe(stage);
  mobile.addEventListener('change', resizeMap);
  map.querySelector('.map-tools').hidden = false;
  previous.addEventListener('click', () => select((current + points.length - 1) % points.length, true));
  next.addEventListener('click', () => select((current + 1) % points.length, true));
  controls.hidden = false;
  select(0);

  if (reduced.matches || !('IntersectionObserver' in window)) return;
  const entrance = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    map.classList.replace('draw-pending', 'in-view');
    entrance.disconnect();
  }, { threshold: .2 });
  map.classList.add('draw-pending');
  entrance.observe(map);
})();
