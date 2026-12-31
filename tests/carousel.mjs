// node tests/carousel.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const root = new URL('../', import.meta.url);
const script = readFileSync(new URL('js/carousel.js', root), 'utf8');
const carousel = runInNewContext(script + '\ncarouselPhotos');

function format(bytes) {
  if (bytes.toString('hex', 0, 3) === 'ffd8ff') return 'jpg';
  if (bytes.toString('hex', 0, 8) === '89504e470d0a1a0a') return 'png';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  throw new Error('Formato de imagen desconocido');
}

for (const mobile of [false, true]) {
  const folder = mobile ? 'ImagenesApoyo/CarruselMovil/' : 'ImagenesApoyo/CarruselPC/';
  const prefix = mobile ? 'hero-movil-' : 'hero-';
  const files = readdirSync(new URL(folder, root)).filter(name => name.startsWith('hero-'));
  for (const name of files) {
    const type = format(readFileSync(new URL(folder + name, root)));
    assert.ok(name.endsWith('.' + type), `${folder}${name} contiene una imagen ${type}`);
  }
  // Una misma posición puede tener dos archivos, uno JPG y otro WebP.
  const count = new Set(files.map(name => name.split('.')[0])).size;
  assert.equal(carousel.count(mobile), count, folder);
  for (let n = 1; n <= count; n++) {
    // Validar la primera ruta solicitada, sin ocultar fallos mediante el respaldo.
    const image = { set src(url) { this.url = url; this.onload(); } };
    await carousel.load(image, n, mobile);
    assert.ok(image.url.startsWith(`${folder}${prefix}${n}.`), image.url);
    assert.ok(files.includes(image.url.slice(folder.length)), `Revisar ruta y mayúsculas de ${image.url}`);
  }
  console.log(`${folder} — ${files.length} imágenes verificadas`);
}
