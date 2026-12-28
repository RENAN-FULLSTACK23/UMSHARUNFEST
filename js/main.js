const desktopSlideCount = 11;
const mobileSlideCount = 11;
const hero = document.querySelector('.hero');
const slides = [...document.querySelectorAll('.hero-image')];
const dots = document.querySelector('.hero-dots');
const mobile = matchMedia('(max-width: 767px)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const photoEditor = document.querySelector('#photo-editor');
const registrationDialog = document.getElementById('registration-dialog');
const invite = document.querySelector('#open-editor');
let index = 0, transitions = 0, active = 0, timer;
let available;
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
  if (!reduced.matches && !photoEditor.open && !registrationDialog.open) timer = setInterval(() => {
    const next = available.findIndex((ok, i) => ok && i > index);
    showSlide(next < 0 ? available.findIndex(Boolean) : next);
  }, 4000);
}

// Reservar ancho de banda para el editor y cargar un solo juego de imágenes.
function loadSlides() {
  const useMobile = mobile.matches;
  const total = useMobile ? mobileSlideCount : desktopSlideCount;
  if (index >= total) index = 0;
  available = Array(total).fill(null);
  dots.replaceChildren();
  for (let i = 0; i < total; i++) {
    const n = i + 1;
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
  }
}
loadSlides();
mobile.addEventListener('change', loadSlides);

const whatsapp = document.querySelector('.hero .actions .secondary');
let whatsappTimer;
let atHome = window.scrollY <= 1;

function collapseWhatsapp() {
  clearTimeout(whatsappTimer);
  whatsapp.classList.remove('is-expanded');
}

function expandWhatsapp() {
  clearTimeout(whatsappTimer);
  whatsapp.classList.add('is-expanded');
  whatsappTimer = setTimeout(collapseWhatsapp, 3000);
}

function resetWhatsapp() {
  collapseWhatsapp();
  atHome = window.scrollY <= 1;
  if (mobile.matches && atHome) whatsappTimer = setTimeout(expandWhatsapp, 2500);
}

window.addEventListener('pageshow', resetWhatsapp);
mobile.addEventListener('change', resetWhatsapp);
window.addEventListener('scroll', () => {
  if (!mobile.matches) return;
  const returned = window.scrollY <= 1;
  if (!returned) collapseWhatsapp();
  else if (!atHome) expandWhatsapp();
  atHome = returned;
}, { passive: true });

whatsapp.addEventListener('click', event => {
  if (!mobile.matches || whatsapp.classList.contains('is-expanded')) return;
  event.preventDefault();
  expandWhatsapp();
});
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

const registrationFrame = document.getElementById('registration-frame');
let registrationOpener;
for (const link of document.querySelectorAll('a[aria-controls="registration-dialog"]')) {
  link.addEventListener('click', event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
        typeof registrationDialog.showModal !== 'function') return;
    event.preventDefault();
    registrationOpener = link;
    registrationDialog.showModal();
    clearInterval(timer);
    if (!registrationFrame.hasAttribute('src')) registrationFrame.src = link.href;
    registrationDialog.dispatchEvent(new Event('registration-open'));
  });
}
document.getElementById('close-registration').addEventListener('click', () => registrationDialog.close());
registrationDialog.addEventListener('close', () => {
  registrationOpener?.focus({ preventScroll: true });
  start();
});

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
const compactHeader = matchMedia('(max-width: 1199px), (hover: none) and (pointer: coarse)');
function closeMenu() { menu.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); toggle.setAttribute('aria-label', 'Abrir menú'); }
toggle.addEventListener('click', () => { const open = menu.classList.toggle('open'); toggle.setAttribute('aria-expanded', String(open)); toggle.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú'); });
document.querySelector('.header').addEventListener('click', e => { if (e.target.closest('a')) closeMenu(); });
document.addEventListener('click', e => {
  if (!menu.contains(e.target) && !toggle.contains(e.target)) closeMenu();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && menu.classList.contains('open')) {
    closeMenu();
    toggle.focus();
  }
});
compactHeader.addEventListener('change', closeMenu);

function initRaceAnimation(video) {
  const space = video.parentElement;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return;

  let transparent = false;
  let failed = false;
  let samples = 0;

  function hideVideo() {
    video.hidden = true;
    video.pause();
  }

  function updatePlayback() {
    if (motion.matches || space.clientWidth < 28 || failed) {
      hideVideo();
      return;
    }
    if (!video.hasAttribute('src')) video.src = video.dataset.src;
    video.hidden = !transparent;
    video.play().catch(() => {
      if (video.paused) video.hidden = true;
    });
  }

  // Poder reproducir WebM no garantiza que el navegador decodifique su canal alfa.
  function checkTransparency() {
    if (transparent || failed || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    if (motion.matches || space.clientWidth < 28) return;
    canvas.width = 80;
    canvas.height = Math.max(1, Math.round(canvas.width * video.videoHeight / video.videoWidth));
    try {
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let hasBackground = false;
      let hasContent = false;
      for (let i = 3; i < pixels.length; i += 4) {
        if (pixels[i] < 240) hasBackground = true;
        if (pixels[i] > 0) hasContent = true;
        if (hasBackground && hasContent) {
          transparent = true;
          video.hidden = false;
          return;
        }
      }
      if (!hasContent) return;
      if (++samples < 8) return;
    } catch {
      // Ocultar la animación si no se puede verificar el canal alfa.
    }
    failed = true;
    hideVideo();
  }

  video.addEventListener('loadeddata', checkTransparency);
  video.addEventListener('timeupdate', checkTransparency);
  video.addEventListener('error', () => {
    failed = true;
    hideVideo();
  });
  motion.addEventListener('change', updatePlayback);
  new ResizeObserver(updatePlayback).observe(space);
  updatePlayback();
}

document.querySelectorAll('.header-animation video, .video-heading video').forEach(initRaceAnimation);
