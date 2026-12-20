const slideNumbers = [1, 2, 3, 4, 5, 6];
const hero = document.querySelector('.hero');
const slides = [...document.querySelectorAll('.hero-image')];
const dots = document.querySelector('.hero-dots');
const mobile = matchMedia('(max-width: 767px)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const photoEditor = document.querySelector('#photo-editor');
const invite = document.querySelector('#open-editor');
let index = 0, transitions = 0, active = 0, timer;
const available = Array(slideNumbers.length).fill(null);
function showSlide(next) {
  if (next === index || !available[next]) return;
  transitions++;
  const incoming = 1 - active;
  slides[incoming].src = available[next];
  slides[incoming].classList.add('active');
  slides[active].classList.remove('active');
  hero.classList.toggle('right', transitions % 2 === 1);
  active = incoming; index = next;
  [...dots.children].forEach(dot => dot.setAttribute('aria-current', String(Number(dot.dataset.index) === index)));
}
function start() {
  clearInterval(timer);
  if (!reduced.matches && !photoEditor.open) timer = setInterval(() => {
    const next = available.findIndex((ok, i) => ok && i > index);
    showSlide(next < 0 ? available.findIndex(Boolean) : next);
  }, 4000);
}

// Reservar ancho de banda para el editor y cargar un solo juego de imágenes.
function loadSlides() {
  const useMobile = mobile.matches;
  available.fill(null);
  dots.replaceChildren();
  slideNumbers.forEach((n, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.hidden = true;
    button.dataset.index = i;
    button.setAttribute('aria-label', `Mostrar imagen ${n}`);
    button.setAttribute('aria-current', String(i === index));
    button.addEventListener('click', () => { showSlide(i); start(); });
    dots.append(button);
    const desktop = `ImagenesApoyo/CarruselPC/hero-${n}.jpg`;
    const image = new Image();
    image.fetchPriority = i === index ? 'high' : 'low';
    image.onload = () => {
      if (!button.isConnected) return;
      available[i] = image.src;
      button.hidden = false;
      if (index === i && slides[active].src !== image.src) slides[active].src = image.src;
    };
    if (useMobile) image.onerror = () => {
      image.onerror = null;
      image.src = desktop;
    };
    image.src = useMobile ? `ImagenesApoyo/CarruselMovil/hero-movil-${n}.jpg` : desktop;
  });
}
loadSlides();
mobile.addEventListener('change', loadSlides);
reduced.addEventListener('change', start);
start();

// El editor y los recursos de los marcos se cargan en la primera apertura.
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}

let editorReady;
invite.addEventListener('click', async () => {
  clearInterval(timer);
  photoEditor.showModal();
  const notice = photoEditor.querySelector('#studio-loading');
  notice.textContent = 'Preparando los marcos…';
  try {
    editorReady ??= Promise.all([
      loadScript('js/photo-crop.js?v=2'),
      loadScript('js/photo-frame.js?v=5'),
      loadScript('js/photo-editor.js?v=3')
    ]).then(() => window.initPhotoEditor(photoEditor));
    const open = await editorReady;
    if (photoEditor.open) open();
  } catch (error) {
    editorReady = null;
    notice.textContent = 'No se pudo cargar el editor. Comprueba tu conexión, cierra y vuelve a intentarlo.';
    console.error(error);
  }
});
photoEditor.querySelector('#close-editor').addEventListener('click', () => photoEditor.close());
photoEditor.addEventListener('close', start);

// Guarda más videos como umsha-2.mp4, umsha-3.mp4, etc. y añádelos a esta lista.
const videos = ['umsha-1.mp4'];
const videoGrid = document.querySelector('#videos');
videos.forEach((nombre, i) => {
  const video = document.createElement('video');
  video.src = `VideosApoyo/VideoMovil/${nombre}`;
  video.controls = true; video.preload = 'metadata'; video.playsInline = true;
  video.setAttribute('aria-label', `Video de Umsha ${i + 1}`);
  videoGrid.append(video);
});
const toggle = document.querySelector('.menu-toggle');
const menu = document.querySelector('.nav');
function closeMenu() { menu.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); toggle.setAttribute('aria-label', 'Abrir menú'); }
toggle.addEventListener('click', () => { const open = menu.classList.toggle('open'); toggle.setAttribute('aria-expanded', String(open)); toggle.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú'); });
document.querySelector('.header').addEventListener('click', e => { if (e.target.closest('a')) closeMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
