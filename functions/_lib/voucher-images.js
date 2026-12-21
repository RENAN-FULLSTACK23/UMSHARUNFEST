export const MAX_BYTES = 5 * 1024 * 1024;
const MAX_PIXELS = 16_000_000;
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

function validDimensions(w, h) {
  return w > 0 && h > 0 && w <= 8192 && h <= 8192 && w * h <= MAX_PIXELS;
}

function tag(bytes, index, value) {
  return [...value].every((char, offset) => bytes[index + offset] === char.charCodeAt(0));
}

const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  for (let i = 0; i < 8; i++) byte = (byte >>> 1) ^ ((byte & 1) ? 0xedb88320 : 0);
  return byte;
});

function pngCrc(bytes, start, end) {
  let crc = 0xffffffff;
  for (let i = start; i < end; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

async function png(bytes, view) {
  if (!PNG_SIGNATURE.every((byte, i) => bytes[i] === byte)) return false;
  let width, height, depth, color, interlace;
  let palette = false;
  const compressed = [];
  let idat = 0;
  let idatClosed = false;
  for (let p = 8; p + 12 <= bytes.length;) {
    const size = view.getUint32(p);
    const data = p + 8;
    const end = data + size;
    if (end + 4 > bytes.length || view.getUint32(end) !== pngCrc(bytes, p + 4, end)) return false;
    const type = String.fromCharCode(...bytes.subarray(p + 4, p + 8));
    if (!/^[A-Za-z]{2}[A-Z][A-Za-z]$/.test(type) || (!width && type !== 'IHDR')) return false;
    if (type === 'IHDR') {
      if (width || size !== 13) return false;
      width = view.getUint32(data);
      height = view.getUint32(data + 4);
      if (!validDimensions(width, height)) return false;
      depth = bytes[data + 8];
      color = bytes[data + 9];
      interlace = bytes[data + 12];
      const depths = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
      if (!depths[color]?.includes(depth) || bytes[data + 10] || bytes[data + 11] || interlace > 1) return false;
    } else if (type === 'PLTE') {
      if (palette || idat || color === 0 || color === 4 || !size || size > 768 || size % 3) return false;
      if (color === 3 && size / 3 > 2 ** depth) return false;
      palette = true;
    } else if (type === 'IDAT') {
      if (idatClosed || (color === 3 && !palette)) return false;
      idat += size;
      if (size) compressed.push(bytes.subarray(data, end));
    } else if (type === 'IEND') {
      if (size !== 0 || idat < 6 || end + 4 !== bytes.length) return false;
      const bitsPerPixel = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[color] * depth;
      return validPngRows(compressed, width, height, bitsPerPixel, interlace);
    } else {
      // Rechazar PNG animados y bloques críticos desconocidos.
      if (['acTL', 'fcTL', 'fdAT'].includes(type) || !(bytes[p + 4] & 32)) return false;
      if (idat) idatClosed = true;
    }
    p = end + 4;
  }
  return false;
}

async function validPngRows(compressed, width, height, bits, interlace) {
  // PNG normal y las siete pasadas de Adam7. Revisar los filtros sin guardar la imagen expandida.
  const passes = interlace
    ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]
    : [[0, 0, 1, 1]];
  const groups = passes.map(([x, y, dx, dy]) => {
    const columns = Math.ceil((width - x) / dx);
    const rows = Math.ceil((height - y) / dy);
    return { rows: columns > 0 ? rows : 0, stride: 1 + Math.ceil(columns * bits / 8) };
  }).filter(group => group.rows > 0);
  const reader = new Blob(compressed).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  let group = 0;
  let remaining = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return group === groups.length && remaining === 0;
      for (let i = 0; i < value.length;) {
        if (!remaining) {
          const current = groups[group];
          if (!current || value[i] > 4) return false;
          remaining = current.stride;
          if (--current.rows === 0) group++;
        }
        const length = Math.min(remaining, value.length - i);
        i += length;
        remaining -= length;
      }
    }
  } catch {
    return false;
  } finally {
    await reader.cancel().catch(() => {});
  }
}

function jpeg(bytes, view) {
  if (view.getUint16(0) !== 0xffd8) return false;
  let frame = false;
  let scan = false;
  let quantization = false;
  let huffman = false;
  for (let p = 2; p < bytes.length;) {
    if (bytes[p++] !== 0xff) return false;
    while (bytes[p] === 0xff) p++;
    const marker = bytes[p++];
    if (marker === 0xd9) return frame && scan && p === bytes.length;
    if (!marker || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || p + 2 > bytes.length) return false;
    const size = view.getUint16(p);
    if (size < 2 || p + size > bytes.length) return false;
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      if (frame || size < 11 || bytes[p + 2] !== 8 || !validDimensions(view.getUint16(p + 5), view.getUint16(p + 3))) return false;
      const components = bytes[p + 7];
      if (![1, 3, 4].includes(components) || size !== 8 + 3 * components) return false;
      frame = true;
    } else if (marker === 0xdb) {
      if (size < 67) return false;
      quantization = true;
    } else if (marker === 0xc4) {
      if (size < 20) return false;
      huffman = true;
    }
    p += size;
    if (marker !== 0xda) continue;
    if (!frame || !quantization || !huffman || size < 8 || size !== 6 + 2 * bytes[p - size + 2]) return false;
    const start = p;
    while (p + 1 < bytes.length) {
      if (bytes[p] !== 0xff) { p++; continue; }
      const next = bytes[p + 1];
      if (next === 0 || (next >= 0xd0 && next <= 0xd7)) { p += 2; continue; }
      break;
    }
    if (p <= start) return false;
    scan = true;
  }
  return false;
}

function webp(bytes, view) {
  if (!tag(bytes, 0, 'RIFF') || !tag(bytes, 8, 'WEBP') || view.getUint32(4, true) !== bytes.length - 8) return false;
  let extended;
  let frame;
  let p = 12;
  for (; p + 8 <= bytes.length;) {
    const size = view.getUint32(p + 4, true);
    const data = p + 8;
    const next = data + size + (size & 1);
    if (next > bytes.length || ((size & 1) && bytes[next - 1] !== 0)) return false;
    if (tag(bytes, p, 'VP8X')) {
      if (p !== 12 || size !== 10 || (bytes[data] & 0xc3) || bytes[data + 1] || bytes[data + 2] || bytes[data + 3]) return false;
      const uint24 = i => bytes[i] + bytes[i + 1] * 256 + bytes[i + 2] * 65536;
      extended = [1 + uint24(data + 4), 1 + uint24(data + 7)];
    } else if (tag(bytes, p, 'VP8 ')) {
      if (frame || size < 11 || (bytes[data] & 1) || !(bytes[data] & 16) || !tag(bytes, data + 3, '\x9d\x01\x2a')) return false;
      if ((view.getUint32(data, true) >>> 5 & 0x7ffff) > size - 10) return false;
      frame = [view.getUint16(data + 6, true) & 0x3fff, view.getUint16(data + 8, true) & 0x3fff];
    } else if (tag(bytes, p, 'VP8L')) {
      if (frame || size < 6 || bytes[data] !== 0x2f) return false;
      const dimensions = view.getUint32(data + 1, true);
      if (dimensions >>> 29) return false;
      frame = [1 + (dimensions & 0x3fff), 1 + (dimensions >>> 14 & 0x3fff)];
    } else if (tag(bytes, p, 'ANIM') || tag(bytes, p, 'ANMF')) {
      return false;
    }
    p = next;
  }
  return p === bytes.length && frame && validDimensions(...frame) &&
    (!extended || frame.every((dimension, i) => dimension === extended[i]));
}

export async function imageType(bytes) {
  if (bytes.length < 16 || bytes.length > MAX_BYTES) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (await png(bytes, view)) return { mime: 'image/png', extension: 'png' };
  if (jpeg(bytes, view)) return { mime: 'image/jpeg', extension: 'jpg' };
  if (webp(bytes, view)) return { mime: 'image/webp', extension: 'webp' };
  return null;
}
