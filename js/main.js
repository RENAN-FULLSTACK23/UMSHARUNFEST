// Añade la sexta foto como hero-6.jpg y hero-movil-6.jpg en sus carpetas.
const imagenesDesktop = [1, 2, 3, 4, 5, 6].map(n => `ImagenesApoyo/CarruselPC/hero-${n}.jpg`);
const imagenesMovil = ['hero-movil-1.jpg', 'hero-movil-2.jpg', 'hero-movil-3.jpeg', 'hero-movil-4.jpeg', 'hero-movil-5.jpg', 'hero-movil-6.jpg'].map(n => `ImagenesApoyo/CarruselMovil/${n}`);
const hero = document.querySelector('.hero');
const slides = [...document.querySelectorAll('.hero-image')];
const dots = document.querySelector('.hero-dots');
const mobile = matchMedia('(max-width: 767px)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let index = 0, transitions = 0, active = 0, timer;
const available = Array(imagenesDesktop.length).fill(false);
const mobileAvailable = Array(imagenesMovil.length).fill(false);
function source(i) { return mobile.matches && mobileAvailable[i] ? imagenesMovil[i] : imagenesDesktop[i]; }
function showSlide(next) {
  if (next === index || !available[next]) return;
  transitions++;
  const incoming = 1 - active;
  slides[incoming].src = source(next);
  slides[incoming].classList.add('active');
  slides[active].classList.remove('active');
  hero.classList.toggle('right', transitions % 2 === 1);
  active = incoming; index = next;
  [...dots.children].forEach(dot => dot.setAttribute('aria-current', String(Number(dot.dataset.index) === index)));
}
function start() {
  clearInterval(timer);
  if (!reduced.matches) timer = setInterval(() => {
    const next = available.findIndex((ok, i) => ok && i > index);
    showSlide(next < 0 ? available.findIndex(Boolean) : next);
  }, 10000);
}
imagenesDesktop.forEach((src, i) => {
  const image = new Image();
  image.onload = () => {
    available[i] = true;
    const button = document.createElement('button');
    button.type = 'button'; button.dataset.index = i;
    button.setAttribute('aria-label', `Mostrar imagen ${i + 1}`);
    button.setAttribute('aria-current', String(i === index));
    button.addEventListener('click', () => { showSlide(i); start(); });
    dots.append(button);
    [...dots.children].sort((a, b) => a.dataset.index - b.dataset.index).forEach(dot => dots.append(dot));
  };
  image.src = src;
});
imagenesMovil.forEach((src, i) => { const image = new Image(); image.onload = () => { mobileAvailable[i] = true; if (mobile.matches && i === index) slides[active].src = src; }; image.src = src; });
mobile.addEventListener('change', () => { slides[active].src = source(index); });
reduced.addEventListener('change', start);
start();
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
menu.addEventListener('click', e => { if (e.target.closest('a')) closeMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
