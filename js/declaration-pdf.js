import { adultPdfVersion, juniorCategory, pdfVersion } from './registration-rules.js?v=2';

const minors = {
  pdf: '/DJ_2/DJ_UMSHA_2027_Infantil_Juvenil_10-16.pdf', preview: '/DJ_2/declaracion.png',
  version: pdfVersion, stampBottom: 66.5
};
const adults = {
  pdf: '/DJ_2/DJ_UMSHA_2027_Libre_17-mas.pdf', preview: '/DJ_2/declaracion-libre.png',
  version: adultPdfVersion, stampBottom: 77.5
};
export const templateFor = category => category === juniorCategory ? minors : adults;
export const stampUrl = '/DJ_2/sellos/sello-responsable.png';
const approvalUrl = '/DJ_2/sellos/sello-aprobacion.png';
const approvalX = 441.4;
const stampSize = 82;
const sources = new Map();

async function fetchTemplate(template) {
  const response = await fetch(template.pdf);
  if (!response.ok) throw new Error('PDF no disponible.');
  const bytes = await response.arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  if (Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('') !== template.version) {
    throw new Error('La plantilla de la declaración cambió.');
  }
  return bytes;
}

async function loadPdf(template) {
  const { PDFDocument } = await import('./vendor/pdf-lib/pdf-lib.esm.min.js');
  if (!sources.has(template)) sources.set(template, await fetchTemplate(template));
  return PDFDocument.load(sources.get(template));
}

// Leer las posiciones reales de los campos AcroForm. La misma capa sirve para la vista y la copia.
export async function createPreview(canvas, template) {
  const pdf = await loadPdf(template);
  const { width, height } = pdf.getPage(0).getSize();
  const fields = pdf.getForm().getFields().flatMap(field => {
    const options = field.getOptions?.();
    return field.acroField.getWidgets().map((widget, index) => ({
      name: field.getName(), option: options?.[index], ...widget.getRectangle()
    }));
  });
  canvas.width = Math.round(width * 3);
  canvas.height = Math.round(height * 3);
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width / width, canvas.height / height);
  ctx.fillStyle = '#0f2638';
  ctx.font = 'bold 10px Arial, sans-serif';
  ctx.textBaseline = 'middle';
  return (person, dj) => {
    const name = [person.nombres, person.apellidos].join(' ').trim();
    const values = template === minors ? {
      ...dj, menor_1_nombre: name, menor_1_dni: person.documento, menor_1_edad: person.edad
    } : {
      ...dj, participante_nombre: name, participante_dni: person.documento,
      participante_edad: person.edad, participante_celular: person.celular,
      categoria: person.categoria === 'MUJERES LIBRE' ? 'Mujeres_Libre' : 'Hombres_Libre'
    };
    ctx.clearRect(0, 0, width, height);
    for (const field of fields) {
      const value = values[field.name];
      if (field.option) {
        if (field.option === value) {
          const x = field.x, y = height - field.y - field.height;
          ctx.strokeStyle = '#057153';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(x + 2, y + 5);
          ctx.lineTo(x + 5, y + 8);
          ctx.lineTo(x + 10, y + 2);
          ctx.stroke();
        }
        continue;
      }
      if (value) ctx.fillText(value, field.x + 2, height - field.y - field.height / 2, field.width - 4);
    }
  };
}

async function loadImage(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

// Coordenadas en puntos desde la esquina inferior izquierda del PDF.
function drawStamp(layer, image, x, { stampBottom }) {
  const ctx = layer.getContext('2d');
  const height = layer.height / ctx.getTransform().d;
  ctx.drawImage(image, x, height - stampBottom - stampSize, stampSize, stampSize);
}

export function animateStamp(stamp) {
  if (!stamp.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  return stamp.animate([
    { transform: 'scale(1.8) rotate(-20deg)', opacity: 0 },
    { transform: 'scale(.9) rotate(4deg)', opacity: 1, offset: .65 },
    { transform: 'none', opacity: 1 }
  ], { duration: 450, easing: 'ease-out' });
}

// Cargar antes de solicitar la aprobación y dibujar solo al recibir la confirmación del servidor.
export async function prepareApprovalStamp(category) {
  const template = templateFor(category);
  const stamp = await loadImage(approvalUrl);
  return async layer => {
    // Superponer solo el sello, en el mismo recuadro del PDF incluso al ampliar la hoja.
    const { a, d } = layer.getContext('2d').getTransform();
    stamp.alt = '';
    stamp.className = 'dj-approval-stamp';
    stamp.style.left = (100 * approvalX * a / layer.width) + '%';
    stamp.style.bottom = (100 * template.stampBottom * d / layer.height) + '%';
    stamp.style.width = (100 * stampSize * a / layer.width) + '%';
    layer.after(stamp);
    try {
      await animateStamp(stamp)?.finished;
    } catch {
      // Si se interrumpe la animación, la aprobación ya está registrada.
    }
    drawStamp(layer, stamp, approvalX, template);
    stamp.remove();
  };
}

async function declarationLayer(person, dj, template) {
  if (dj?.version_pdf !== template.version) throw new Error('Versión de la declaración no disponible.');
  const layer = document.createElement('canvas');
  const [draw, stamp, approval] = await Promise.all([
    createPreview(layer, template), loadImage(stampUrl),
    dj.aceptada === 1 && dj.aprobada_en ? loadImage(approvalUrl) : null
  ]);
  draw(person, dj);
  drawStamp(layer, stamp, 303.3, template);
  if (approval) drawStamp(layer, approval, approvalX, template);
  return layer;
}

export async function previewDeclaration(person, dj) {
  if (dj?.aceptada !== 1) throw new Error('Declaración no disponible.');
  const template = templateFor(person.categoria);
  const [layer, page] = await Promise.all([declarationLayer(person, dj, template), loadImage(template.preview)]);
  const ctx = layer.getContext('2d');
  const { a, d } = ctx.getTransform();
  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  ctx.drawImage(page, 0, 0, layer.width / a, layer.height / d);
  ctx.restore();
  return layer;
}

export async function downloadDeclaration(person, dj) {
  const template = templateFor(person.categoria);
  const layer = await declarationLayer(person, dj, template);
  const pdf = await loadPdf(template);
  const page = pdf.getPage(0);
  pdf.getForm().flatten();
  // Los datos y los sellos forman una sola imagen, sin campos de sello editables.
  const content = await pdf.embedPng(layer.toDataURL());
  page.drawImage(content, { x: 0, y: 0, ...page.getSize() });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([await pdf.save()], { type: 'application/pdf' }));
  const firstName = person.nombres.trim().split(/\s+/, 1)[0];
  link.download = dj.aprobada_en ? 'DJ-UMSHA-Aprobada-' + firstName + '.pdf' : 'Declaracion-UMSHA-2027.pdf';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
