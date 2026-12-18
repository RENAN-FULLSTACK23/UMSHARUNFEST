/* Capa transparente a resolución completa para la vista previa y el JPG. */
window.loadPhotoFrame = async function () {
  // Mantener las ilustraciones originales y componerlas en torno al área del atleta.
  async function loadArt(filename) {
    const image = new Image();
    image.src = `MarcoCompetidores/${filename}`;
    await image.decode();
    return image;
  }
  const [vertical, horizontal, runners, umsha] = await Promise.all([
    'base-umsha-vertical.png',
    'base-umsha-horizontal.png',
    'Cuerdas trenzadas y zapatillas negras.png',
    'Mono trepando un umsha festivo.png'
  ].map(loadArt));

  const ink = '#05150e';
  const lime = '#35ff46';
  const white = '#f9fff8';

  function illustrations(ctx, portrait, bannerY) {
    function place(image, x, bottom, width) {
      const height = width * image.naturalHeight / image.naturalWidth;
      ctx.drawImage(image, x, bottom - height, width, height);
    }
    ctx.save();
    ctx.imageSmoothingQuality = 'high';
    ctx.shadowColor = '#00150999';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 8;
    if (portrait) {
      place(umsha, 756, bannerY + 58, 320);
      place(runners, 2, bannerY - 54, 427);
    } else {
      place(umsha, 1552, 1080, 358);
      place(runners, 1162, 1061, 610);
    }
    ctx.restore();
  }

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

  function raceBanner(ctx, x, y, width) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-.04);
    ctx.scale(width / 720, width / 720);
    ctx.transform(1, 0, -.22, 1, 0, 0);
    ctx.fillStyle = lime;
    ctx.fillRect(-360, -50, 720, 100);
    ctx.fillRect(-386, -50, 16, 100);
    ctx.fillStyle = '#ff5076';
    ctx.fillRect(-409, -50, 13, 100);
    ctx.fillStyle = '#ffc338';
    ctx.fillRect(372, -50, 19, 100);
    text(ctx, '¡YO CORRO LOS 6K!', 0, 23, 65, 665, ink, { center: true, tracking: -2 });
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

  function footer(ctx, w, h, portrait, name, club) {
    const hasDetails = name || club;
    const center = portrait;
    const x = center ? w / 2 : 96;
    const space = center ? 786 : 1060;
    const bottom = h - (center ? 229 : 144);
    const nameY = bottom - (club ? 74 : 0);
    const lines = nameLines(name, portrait);
    const bannerY = nameY - (name ? (lines.length > 1 ? 207 : 177) : club ? 50 : 66);
    const bannerWidth = center ? (hasDetails ? 670 : 760) : (hasDetails ? 622 : 850);
    illustrations(ctx, portrait, bannerY);
    raceBanner(ctx, center ? x : x + bannerWidth * .58, bannerY, bannerWidth);
    if (name) {
      lines.forEach((line, i) => {
        const y = nameY - (lines.length - i - 1) * 72;
        text(ctx, line, x, y, lines.length > 1 ? 70 : 103, space, white,
          { center, italic: true, tracking: -2 });
      });
    }
    if (club) {
      text(ctx, club.toLocaleUpperCase('es'), x, bottom, 45, space, lime,
        { center, light: true, tracking: 4 });
    }
    if (portrait) {
      text(ctx, '24 ENE 2027   /   RIOJA, PERÚ', x, h - 141, 34, 650, white,
        { center, light: true, tracking: 2 });
      text(ctx, '#YoCorroLaUmsha2027', x, h - 74, 31, 560, lime, { center, light: true });
    } else {
      text(ctx, '24 ENE 2027   /   RIOJA, PERÚ', x, h - 58, 33, 660, white, { light: true, tracking: 3 });
      text(ctx, '#YoCorroLaUmsha2027', 723, h - 58, 35, 421, lime, { light: true });
    }
  }

  return (canvas, name, club) => {
    const ctx = canvas.getContext('2d');
    const { width: w, height: h } = canvas;
    const portrait = h > w;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(portrait ? vertical : horizontal, 0, 0, w, h);
    footer(ctx, w, h, portrait, name, club);
  };
};
