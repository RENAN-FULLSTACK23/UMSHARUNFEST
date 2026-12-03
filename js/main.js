// Rutas editables. Las imágenes móviles se usan automáticamente cuando existen.
const imagenesDesktop = [1, 2, 3, 4, 5].map(n => `ImagenesApoyo/CarruselPC/hero-${n}.jpg`);
const imagenesMovil = [1, 2, 3, 4, 5].map(n => `ImagenesApoyo/CarruselMovil/hero-movil-${n}.jpg`);
// Ajusta el encuadre de cada fotografía sin modificarla.
const posiciones = ['center', 'center', 'center', 'center', 'center'];
const hero = document.querySelector('.hero');
const slides = [...document.querySelectorAll('.hero-image')];
const dots = document.querySelector('.hero-dots');
const mobile = matchMedia('(max-width: 767px)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let index = 0, transitions = 0, active = 0, timer;
const mobileAvailable = Array(5).fill(false);
imagenesMovil.forEach((src, i) => { const image = new Image(); image.onload = () => { mobileAvailable[i] = true; if (mobile.matches && i === index) slides[active].src = src; }; image.src = src; });
function source(i) { return mobile.matches && mobileAvailable[i] ? imagenesMovil[i] : imagenesDesktop[i]; }
function showSlide(next) {
  if (next === index) return;
  transitions++;
  const incoming = 1 - active;
  slides[incoming].src = source(next);
  slides[incoming].style.objectPosition = posiciones[next];
  slides[incoming].classList.add('active');
  slides[active].classList.remove('active');
  hero.classList.toggle('right', transitions % 2 === 1);
  active = incoming; index = next;
  [...dots.children].forEach((dot, i) => dot.setAttribute('aria-current', String(i === index)));
}
function start() { clearInterval(timer); if (!reduced.matches) timer = setInterval(() => showSlide((index + 1) % 5), 10000); }
imagenesDesktop.forEach((_, i) => { const button = document.createElement('button'); button.type = 'button'; button.setAttribute('aria-label', `Mostrar imagen ${i + 1}`); button.setAttribute('aria-current', String(i === 0)); button.addEventListener('click', () => { showSlide(i); start(); }); dots.append(button); });
mobile.addEventListener('change', () => { slides[active].src = source(index); });
reduced.addEventListener('change', start);
start();
const toggle = document.querySelector('.menu-toggle');
const menu = document.querySelector('.nav');
function closeMenu() { menu.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); toggle.setAttribute('aria-label', 'Abrir menú'); }
toggle.addEventListener('click', () => { const open = menu.classList.toggle('open'); toggle.setAttribute('aria-expanded', String(open)); toggle.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú'); });
menu.addEventListener('click', e => { if (e.target.closest('a')) closeMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
