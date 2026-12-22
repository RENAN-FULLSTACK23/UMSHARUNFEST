import { pdfVersion } from './registration-rules.js';

const template = '/DJ_2/DJ_UMSHA_2027_Infantil_Juvenil_10-16.pdf';
export const stampUrl = '/DJ_2/sellos/sello-responsable.png';
const approvalUrl = '/DJ_2/sellos/sello-aprobacion.png';
let source;

async function fetchTemplate() {
  const response = await fetch(template);
  if (!response.ok) throw new Error('PDF no disponible.');
  const bytes = await response.arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  if (Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('') !== pdfVersion) {
    throw new Error('La plantilla de la declaración cambió.');
  }
  return bytes;
}

async function loadPdf() {
  const { PDFDocument } = await import('./vendor/pdf-lib/pdf-lib.esm.min.js');
  source ??= await fetchTemplate();
  return PDFDocument.load(source);
}

// Leer las posiciones reales de los campos AcroForm. La misma capa sirve para la vista y la copia.
export async function createPreview(canvas) {
  const pdf = await loadPdf();
  const { width, height } = pdf.getPage(0).getSize();
  const fields = pdf.getForm().getFields().map(field => ({
    name: field.getName(), ...field.acroField.getWidgets()[0].getRectangle()
  }));
  canvas.width = Math.round(width * 3);
  canvas.height = Math.round(height * 3);
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width / width, canvas.height / height);
  ctx.fillStyle = '#0f2638';
  ctx.font = 'bold 10px Arial, sans-serif';
  ctx.textBaseline = 'middle';
  return (child, dj) => {
    const values = {
      ...dj, menor_1_nombre: [child.nombres, child.apellidos].join(' ').trim(),
      menor_1_dni: child.documento, menor_1_edad: child.edad
    };
    ctx.clearRect(0, 0, width, height);
    for (const field of fields) {
      const value = values[field.name];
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
function drawStamp(layer, image, x) {
  const ctx = layer.getContext('2d');
  const height = layer.height / ctx.getTransform().d;
  ctx.drawImage(image, x, height - 66.5 - 82, 82, 82);
}

// Cargar antes de solicitar la aprobación y dibujar solo al recibir la confirmación del servidor.
export async function prepareApprovalStamp() {
  const stamp = await loadImage(approvalUrl);
  return layer => drawStamp(layer, stamp, 441.4);
}

async function declarationLayer(child, dj) {
  if (dj?.version_pdf !== pdfVersion) throw new Error('Versión de la declaración no disponible.');
  const layer = document.createElement('canvas');
  const [draw, stamp, approve] = await Promise.all([
    createPreview(layer), loadImage(stampUrl),
    dj.aceptada === 1 && dj.aprobada_en ? prepareApprovalStamp() : null
  ]);
  draw(child, dj);
  drawStamp(layer, stamp, 303.3);
  approve?.(layer);
  return layer;
}

export async function previewDeclaration(child, dj) {
  if (dj?.aceptada !== 1) throw new Error('Declaración no disponible.');
  const [layer, page] = await Promise.all([declarationLayer(child, dj), loadImage('/DJ_2/declaracion.png')]);
  const ctx = layer.getContext('2d');
  const { a, d } = ctx.getTransform();
  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  ctx.drawImage(page, 0, 0, layer.width / a, layer.height / d);
  ctx.restore();
  return layer;
}

export async function downloadDeclaration(child, dj) {
  const layer = await declarationLayer(child, dj);
  const pdf = await loadPdf();
  const page = pdf.getPage(0);
  pdf.getForm().flatten();
  // Los datos y los sellos forman una sola imagen, sin campos de sello editables.
  const content = await pdf.embedPng(layer.toDataURL());
  page.drawImage(content, { x: 0, y: 0, ...page.getSize() });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([await pdf.save()], { type: 'application/pdf' }));
  link.download = dj.aprobada_en ? 'DJ-UMSHA-2027-aprobada-' + child.id + '.pdf' : 'Declaracion-UMSHA-2027.pdf';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
