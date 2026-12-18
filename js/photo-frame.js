/* Las referencias son solo para la vista previa. Las plantillas son PNG transparentes. */
window.loadPhotoFrame = async function () {
  async function loadArt(filename) {
    const image = new Image();
    image.src = `MarcoCompetidores/${filename}`;
    await image.decode();
    return image;
  }

  // Medir una vez la ventana transparente sin contar el pie ni píxeles aislados.
  function photoHeight(template) {
    const sample = document.createElement('canvas');
    sample.width = sample.height = 100;
    const ctx = sample.getContext('2d');
    ctx.drawImage(template, 0, 0, 100, 100);
    try {
      const pixels = ctx.getImageData(0, 0, 100, 100).data;
      for (let row = 99; row >= 0; row--) {
        let visible = 0;
        for (let col = 0; col < 100; col++) {
          if (pixels[(row * 100 + col) * 4 + 3] < 200) visible++;
        }
        if (visible >= 3) return Math.min(1, (row + 2) / 100);
      }
    } catch {
      // Al abrir index.html directamente el navegador puede restringir la lectura.
    }
    return 1;
  }

  const [vertical, horizontal] = await Promise.all(['vertical', 'horizontal'].map(async format => {
    const [template, reference] = await Promise.all([
      loadArt(`plantilla-${format}.png`),
      loadArt(`referencia-${format}.png`).catch(() => null)
    ]);
    return { template, reference, height: photoHeight(template) };
  }));

  const lime = '#35ff46';
  const white = '#f9fff8';

  function text(ctx, value, x, y, size, maxWidth, color, { center, italic, light, tracking = 0, rowHeight } = {}) {
    ctx.save();
    ctx.translate(x, y);
    if (italic) ctx.transform(1, 0, -.17, 1, 0, 0);
    ctx.font = light ? `bold ${size}px Arial, sans-serif` : `900 ${size}px "Arial Black", Arial, sans-serif`;
    ctx.textAlign = center ? 'center' : 'left';
    if ('letterSpacing' in ctx) ctx.letterSpacing = tracking + 'px';
    const { width, actualBoundingBoxAscent: ascent, actualBoundingBoxDescent: descent } = ctx.measureText(value);
    // Ajustar primero el tamaño y, solo en nombres largos, condensar las letras.
    const scale = Math.min(1, maxWidth / width);
    const heightScale = rowHeight ? Math.min(1, rowHeight / (ascent + descent)) : 1;
    ctx.scale(scale, Math.min(heightScale, Math.max(.66, scale)));
    ctx.fillStyle = color;
    ctx.fillText(value, 0, rowHeight ? (ascent - descent) / 2 : 0);
    ctx.restore();
  }

  function nameLines(name, portrait) {
    const words = name.toLocaleUpperCase('es').split(/\s+/);
    if (words.length === 1 || name.length < (portrait ? 20 : 29)) return [words.join(' ')];
    // Dividir por el espacio más cercano al centro, respetando nombres compuestos.
    let split = 1;
    for (let i = 2; i < words.length; i++) {
      if (Math.abs(words.slice(0, i).join(' ').length - name.length / 2) <
          Math.abs(words.slice(0, split).join(' ').length - name.length / 2)) split = i;
    }
    return [words.slice(0, split).join(' '), words.slice(split).join(' ')];
  }

  function horizontalDetails(ctx, name, club) {
    // En 1920 × 1080, el lema termina en y=834 y la fecha comienza en y=992.
    const lines = name ? nameLines(name, false) : [];
    const multiline = lines.length > 1;
    const nameHeight = multiline ? 41 : 72;
    const clubHeight = 36;
    const gap = multiline ? 8 : 16;
    const rows = lines.length + (club ? 1 : 0);
    const height = lines.length * nameHeight + (club ? clubHeight : 0) + (rows - 1) * gap;
    const x = ctx.canvas.width / 2;
    let top = 913 - height / 2;
    for (const line of lines) {
      text(ctx, line, x, top + nameHeight / 2, multiline ? 47 : 80, 1220, white,
        { center: true, italic: true, tracking: -2, rowHeight: nameHeight });
      top += nameHeight + gap;
    }
    if (club) {
      text(ctx, club.toLocaleUpperCase('es'), x, top + clubHeight / 2, 43, 1220, lime,
        { center: true, light: true, tracking: 4, rowHeight: clubHeight });
    }
  }

  function render(canvas, name, club, hashtag) {
    const ctx = canvas.getContext('2d');
    const { width: w, height: h } = canvas;
    const portrait = h > w;
    const { template } = portrait ? vertical : horizontal;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(template, 0, 0, w, h);

    const x = w / 2;
    if (!portrait) {
      if (name || club) horizontalDetails(ctx, name, club);
      if (hashtag) text(ctx, hashtag, x, h - 17, 35, 421, lime, { center: true, light: true });
      return;
    }

    const bottom = h - 229;
    if (name) {
      const lines = nameLines(name, true);
      const nameY = bottom - (club ? 74 : 36);
      lines.forEach((line, i) => {
        const y = nameY - (lines.length - i - 1) * 72;
        text(ctx, line, x, y, lines.length > 1 ? 70 : 103, 786, white,
          { center: true, italic: true, tracking: -2 });
      });
    }
    if (club) {
      text(ctx, club.toLocaleUpperCase('es'), x, bottom - (name ? 0 : 55), 45, 786, lime,
        { center: true, light: true, tracking: 4 });
    }
    if (hashtag) text(ctx, hashtag, x, h - 74, 31, 560, lime, { center: true, light: true });
  }

  function drawReference(ctx) {
    const { width, height } = ctx.canvas;
    const { reference } = height > width ? vertical : horizontal;
    if (!reference) return;
    const scale = Math.max(width / reference.naturalWidth, height / reference.naturalHeight);
    const w = reference.naturalWidth * scale;
    const h = reference.naturalHeight * scale;
    ctx.drawImage(reference, (width - w) / 2, (height - h) / 2, w, h);
  }

  return { render, drawReference, photoHeight: { vertical: vertical.height, horizontal: horizontal.height } };
};
