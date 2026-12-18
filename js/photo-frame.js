/* Las referencias son solo para la vista previa. Las plantillas son PNG transparentes. */
window.loadPhotoFrame = async function () {
  async function loadArt(filename) {
    const image = new Image();
    image.src = `MarcoCompetidores/${filename}`;
    await image.decode();
    return image;
  }

  const [vertical, horizontal] = await Promise.all(['vertical', 'horizontal'].map(async format => {
    const [template, reference] = await Promise.all([
      loadArt(`plantilla-${format}.png`),
      loadArt(`referencia-${format}.png`).catch(() => null)
    ]);
    return { template, reference };
  }));

  const lime = '#35ff46';
  const white = '#f9fff8';

  function text(ctx, value, x, y, size, maxWidth, color, { center, italic, light, tracking = 0 } = {}) {
    ctx.save();
    ctx.translate(x, y);
    if (italic) ctx.transform(1, 0, -.17, 1, 0, 0);
    ctx.font = light ? `bold ${size}px Arial, sans-serif` : `900 ${size}px "Arial Black", Arial, sans-serif`;
    ctx.textAlign = center ? 'center' : 'left';
    if ('letterSpacing' in ctx) ctx.letterSpacing = tracking + 'px';
    const width = ctx.measureText(value).width;
    // Ajustar primero el tamaño y, solo en nombres largos, condensar las letras.
    const scale = Math.min(1, maxWidth / width);
    ctx.scale(scale, Math.max(.66, scale));
    ctx.fillStyle = color;
    ctx.fillText(value, 0, 0);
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

  function render(canvas, name, club, hashtag) {
    const ctx = canvas.getContext('2d');
    const { width: w, height: h } = canvas;
    const portrait = h > w;
    const { template } = portrait ? vertical : horizontal;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(template, 0, 0, w, h);

    // Mantener libres las zonas del diseño reservadas al nombre, club y hashtag.
    const center = portrait;
    const x = center ? w / 2 : 96;
    const space = center ? 786 : 1060;
    const bottom = h - (center ? 229 : 144);
    if (name) {
      const lines = nameLines(name, portrait);
      const nameY = bottom - (club ? 74 : 36);
      lines.forEach((line, i) => {
        const y = nameY - (lines.length - i - 1) * 72;
        text(ctx, line, x, y, lines.length > 1 ? 70 : 103, space, white,
          { center, italic: true, tracking: -2 });
      });
    }
    if (club) {
      text(ctx, club.toLocaleUpperCase('es'), x, bottom - (name ? 0 : 55), 45, space, lime,
        { center, light: true, tracking: 4 });
    }
    if (hashtag) {
      if (portrait) text(ctx, hashtag, x, h - 74, 31, 560, lime, { center, light: true });
      else text(ctx, hashtag, w / 2, h - 17, 35, 421, lime, { center: true, light: true });
    }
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

  return { render, drawReference };
};
