(() => {
  // Las fotos se guardan en ImagenesApoyo/Recorrido/. Si foto queda vacía se muestra solo el texto.
  const salida = {
    nombre: 'Salida', descripcion: 'Balneario San Juan de Urifico', foto: ''
  };
  const llegada = {
    nombre: 'Llegada', descripcion: 'Balneario San Juan de Urifico', foto: ''
  };
  // Lugares destacados, ordenados automáticamente según la distancia desde la salida.
  // Copia una fila por lugar. Si coincide con un kilómetro, sustituye su ficha de altitud.
  const lugares = [
    // { km: 1.5, nombre: 'Nombre del lugar', descripcion: 'Breve descripción.', foto: 'lugar.webp', alt: 'Descripción de la foto' },
  ];

  const map = document.querySelector('.course-map');
  const svg = map.querySelector('.course-track');
  const terrain = svg.querySelector('.course-terrain');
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
    ['Jirón Venecia', 846, 43],
    ['Jirón Arica', 843, 51]
  ];
  const stops = new Map();
  kmPoints.forEach(([nombre, altitude, ascent], i) => {
    stops.set(i + 1, {
      km: i + 1, nombre,
      descripcion: 'Altitud aprox. ' + altitude + ' m · Ascenso acumulado ' + ascent + ' m'
    });
  });
  for (const place of lugares) {
    if (place.km > 0 && place.km < distance) stops.set(place.km, { ...place, destacado: true });
  }
  const points = [
    { ...salida, km: 0 },
    ...[...stops.values()].sort((a, b) => a.km - b.km),
    { ...llegada, km: Math.round(distance * 10) / 10 }
  ];
  let current = -1;

  photo.addEventListener('load', () => { photo.hidden = false; });
  photo.addEventListener('error', () => { photo.hidden = true; });

  function select(index) {
    if (index === current) return;
    const point = points[index];
    markers.children[current]?.setAttribute('aria-pressed', 'false');
    markers.children[index].setAttribute('aria-pressed', 'true');
    kmLabel.textContent = 'KM ' + formatKm.format(point.km);
    title.textContent = point.nombre;
    description.textContent = point.descripcion;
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
      if (event.pointerType === 'mouse') select(index);
    });
    button.addEventListener('focus', () => select(index));
    button.addEventListener('click', () => select(index));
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
    arrow.setAttribute('transform', 'translate(' + a.x + ' ' + a.y + ') rotate(' + angle + ')');
    arrows.append(arrow);
  }

  // El mapa mira al norte en el móvil y gira con el circuito en escritorio.
  const wideView = svg.getAttribute('viewBox');
  const wideRotation = terrain.getAttribute('transform');
  function orientMap() {
    svg.setAttribute('viewBox', mobile.matches ? '3300 2500 2700 2740' : wideView);
    terrain.setAttribute('transform', mobile.matches ? '' : wideRotation);
    const frame = svg.viewBox.baseVal;
    const rotation = terrain.transform.baseVal.consolidate()?.matrix;
    points.forEach(({ km }, i) => {
      // Salida y llegada son dos momentos de un mismo punto en el balneario.
      const metres = i === points.length - 1 ? 0 : km * 1000;
      const location = path.getPointAtLength(metres);
      const position = rotation ? location.matrixTransform(rotation) : location;
      const button = markers.children[i];
      button.style.left = (position.x - frame.x) * 100 / frame.width + '%';
      button.style.top = (position.y - frame.y) * 100 / frame.height + '%';
    });
  }
  orientMap();
  mobile.addEventListener('change', orientMap);
  previous.addEventListener('click', () => select((current + points.length - 1) % points.length));
  next.addEventListener('click', () => select((current + 1) % points.length));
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
