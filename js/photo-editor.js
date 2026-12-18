window.initPhotoEditor = async function (dialog) {
  const select = selector => dialog.querySelector(selector);
  const studio = select('.studio');
  const preview = select('#photo-view');
  const ctx = preview.getContext('2d', { alpha: false });
  const overlay = document.createElement('canvas');
  const form = select('#photo-settings');
  const name = select('#athlete');
  const club = select('#club');
  const hashtag = select('#hashtag');
  const addPhoto = select('#add-photo');
  const zoom = select('#photo-zoom');
  const generate = select('#generate-photo');
  const results = select('#photo-result');
  const resultImage = select('#result-photo');
  const download = select('#download-photo');
  const share = select('#share-photo');
  const message = select('#post-message');
  const status = select('#studio-status');
  const expand = select('#expand-photo');
  const crop = new PhotoCrop(preview, requestPreview);
  const frame = await loadPhotoFrame();

  let photo = null;
  let file = null;
  let busy = false;
  let session = 0;
  let pendingDraw = 0;
  let frameDirty = true;

  function currentTag() {
    const value = hashtag.value.normalize('NFC').replace(/[^\p{L}\p{M}\p{N}_]/gu, '');
    return value ? '#' + value : '';
  }

  function requestPreview() {
    if (pendingDraw) return;
    pendingDraw = requestAnimationFrame(() => {
      pendingDraw = 0;
      draw(ctx);
      zoom.value = crop.zoom;
      select('#zoom-out').disabled = crop.zoom <= 1;
      select('#zoom-in').disabled = crop.zoom >= 4;
    });
  }

  function draw(target) {
    if (frameDirty) {
      const tag = currentTag();
      frame.render(overlay, name.value.trim(), club.value.trim(), tag);
      const eventTag = '#UmshaRunFest2027';
      select('#post-tags').textContent = tag.toLowerCase() === eventTag.toLowerCase()
        ? tag : [tag, eventTag].filter(Boolean).join(' ');
      frameDirty = false;
    }
    const { width, height } = target.canvas;
    target.fillStyle = '#07100b';
    target.fillRect(0, 0, width, height);
    target.imageSmoothingQuality = target === ctx ? 'medium' : 'high';
    if (photo) {
      crop.draw(target);
    } else if (target === ctx) {
      frame.drawReference(target);
    }
    target.drawImage(overlay, 0, 0, width, height);
  }

  function updateFrame() {
    frameDirty = true;
    requestPreview();
  }

  function changeFormat() {
    studio.dataset.format = form.elements.format.value;
    const vertical = studio.dataset.format === 'vertical';
    overlay.width = vertical ? 1080 : 1920;
    overlay.height = vertical ? 1920 : 1080;
    preview.width = overlay.width / 2;
    preview.height = overlay.height / 2;
    crop.setPhotoHeight(frame.photoHeight[studio.dataset.format]);
    select('#resolution').textContent = `${overlay.width} × ${overlay.height} px`;
    updateFrame();
  }

  function setBusy(value) {
    busy = value;
    form.inert = busy;
    addPhoto.disabled = busy;
    select('.photo-tools').inert = busy;
    crop.setEnabled(!busy && !file);
    generate.disabled = busy || !photo;
    generate.querySelector('span').textContent = busy && photo ? 'Procesando…' : 'Aceptar y generar';
  }

  function showEditor() {
    setExpanded(false);
    for (const piece of dialog.querySelectorAll('.confetti')) piece.remove();
    if (file) {
      URL.revokeObjectURL(download.href);
      download.removeAttribute('href');
      resultImage.removeAttribute('src');
      file = null;
    }
    status.textContent = '';
    results.hidden = resultImage.hidden = true;
    form.hidden = preview.hidden = false;
    addPhoto.hidden = !!photo;
    select('#photo-help').hidden = !photo;
    select('.photo-tools').hidden = !photo;
    select('#choose-photo strong').textContent = photo ? 'Cambiar foto' : 'Elegir foto';
    select('#preview-label').textContent = photo ? 'Vista previa' : 'Referencia';
    const dragHint = matchMedia('(pointer: coarse)').matches
      ? 'Arrastra la foto o toca las flechas para ajustarla.'
      : 'Arrastra la foto o usa las flechas para moverla.';
    select('#photo-help').textContent = photo ? dragHint : 'Elige el formato y agrega tu foto al marco.';
    if (photo) preview.tabIndex = 0;
    else preview.removeAttribute('tabindex');
    setBusy(false);
    dialog.scrollTop = 0;
    requestPreview();
  }

  function setExpanded(active) {
    studio.classList.toggle('expanded', active);
    expand.setAttribute('aria-expanded', active);
    expand.querySelector('span').textContent = active ? 'Volver' : 'Ampliar';
    dialog.scrollTop = 0;
  }

  expand.addEventListener('click', () => setExpanded(!studio.classList.contains('expanded')));
  dialog.addEventListener('cancel', event => {
    if (!studio.classList.contains('expanded')) return;
    event.preventDefault();
    setExpanded(false);
  });

  function resetEditor() {
    session++;
    crop.setImage(null);
    photo?.close?.();
    photo = null;
    form.reset();
    showEditor();
    changeFormat();
  }

  async function choosePhoto(source) {
    if (!source || busy || file) return;
    const current = session;
    setBusy(true);
    status.textContent = 'Abriendo foto…';
    const url = URL.createObjectURL(source);
    try {
      if (source.type === 'image/svg+xml' || /\.svgz?$/i.test(source.name)) throw new Error();
      const image = new Image();
      image.src = url;
      await image.decode();
      if (!image.naturalWidth || !image.naturalHeight) throw new Error();
      // Limitar la memoria de la vista previa con fotos de cámaras de alta resolución.
      let loaded = image;
      const ratio = Math.min(1, 4096 / Math.max(image.naturalWidth, image.naturalHeight));
      if (window.createImageBitmap) {
        const options = ratio === 1 ? {} : {
          resizeWidth: Math.max(1, Math.round(image.naturalWidth * ratio)),
          resizeHeight: Math.max(1, Math.round(image.naturalHeight * ratio)),
          resizeQuality: 'high'
        };
        loaded = await createImageBitmap(image, options).catch(() => image);
      }
      if (current !== session) {
        loaded.close?.();
        return;
      }
      photo?.close?.();
      photo = loaded;
      crop.setImage(loaded);
      showEditor();
      preview.focus({ preventScroll: true });
    } catch {
      if (current === session) status.textContent = 'No se pudo leer esa foto. Prueba con una imagen JPG, PNG o WebP.';
    } finally {
      URL.revokeObjectURL(url);
      if (current === session) setBusy(false);
    }
  }

  function celebrate() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const colors = ['#01f601', '#ffc630', '#fd4a7d', '#39ddfb'];
    for (let i = 0; i < 28; i++) {
      const ribbon = document.createElement('i');
      ribbon.className = 'confetti';
      ribbon.style.background = colors[i % colors.length];
      ribbon.style.setProperty('--start', Math.random() * 100 + '%');
      ribbon.style.setProperty('--delay', Math.random() * .45 + 's');
      ribbon.addEventListener('animationend', () => ribbon.remove(), { once: true });
      select('.preview').append(ribbon);
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!photo || busy || file) return;
    const current = session;
    setBusy(true);
    status.textContent = '';
    const output = document.createElement('canvas');
    try {
      output.width = overlay.width;
      output.height = overlay.height;
      draw(output.getContext('2d', { alpha: false }));
      const blob = await new Promise(resolve => output.toBlob(resolve, 'image/jpeg', .96));
      if (current !== session) return;
      if (!blob) throw new Error();
      const filename = `UMSHA-Run-Fest-2027-${studio.dataset.format}.jpg`;
      const generated = new File([blob], filename, { type: blob.type });
      const url = URL.createObjectURL(generated);
      file = generated;
      download.download = filename;
      download.href = resultImage.src = url;
      share.hidden = true;
      try {
        share.hidden = !(navigator.share && navigator.canShare?.({ files: [file] }));
      } catch {
        // Algunos navegadores bloquean Web Share. La descarga sigue disponible.
      }
      results.hidden = resultImage.hidden = false;
      setExpanded(false);
      form.hidden = preview.hidden = select('.photo-tools').hidden = true;
      select('#preview-label').textContent = 'Foto final';
      select('#photo-help').textContent = 'Tu foto está lista para descargar.';
      dialog.scrollTop = 0;
      select('#result-title').focus({ preventScroll: true });
      celebrate();
    } catch {
      if (current === session) status.textContent = location.protocol === 'file:'
        ? 'Abre el sitio desde un servidor local o Cloudflare Pages para descargar tu foto.'
        : 'No se pudo generar la imagen. Vuelve a intentarlo o elige otra foto.';
    } finally {
      output.width = output.height = 0;
      if (current === session) setBusy(false);
    }
  });

  for (const radio of form.elements.format) radio.addEventListener('change', changeFormat);
  name.addEventListener('input', updateFrame);
  club.addEventListener('input', updateFrame);
  hashtag.addEventListener('input', updateFrame);
  hashtag.addEventListener('blur', () => { hashtag.value = currentTag(); });
  for (const button of select('.photo-position').querySelectorAll('button')) {
    const { dx = 0, dy = 0 } = button.dataset;
    button.addEventListener('click', () => crop.nudge(Number(dx), Number(dy)));
  }
  zoom.addEventListener('input', () => crop.setZoom(zoom.valueAsNumber));
  select('#zoom-in').addEventListener('click', () => crop.setZoom(crop.zoom + .2));
  select('#zoom-out').addEventListener('click', () => crop.setZoom(crop.zoom - .2));
  select('#rotate-photo').addEventListener('click', () => crop.rotate());
  select('#reset-photo').addEventListener('click', () => crop.reset());

  select('#choose-photo').addEventListener('click', () => select('#choose-file').click());
  addPhoto.addEventListener('click', () => select('#choose-file').click());
  preview.addEventListener('click', () => { if (!photo) addPhoto.click(); });
  select('#take-photo').addEventListener('click', () => select('#camera-file').click());
  for (const input of form.querySelectorAll('input[type=file]')) {
    input.addEventListener('change', () => {
      choosePhoto(input.files[0]);
      input.value = '';
    });
  }
  dialog.addEventListener('dragover', event => {
    event.preventDefault();
    if (event.dataTransfer.types.includes('Files')) dialog.classList.add('dragging');
  });
  dialog.addEventListener('dragleave', event => {
    if (!dialog.contains(event.relatedTarget)) dialog.classList.remove('dragging');
  });
  dialog.addEventListener('drop', event => {
    event.preventDefault();
    dialog.classList.remove('dragging');
    choosePhoto(event.dataTransfer.files[0]);
  });

  share.addEventListener('click', async () => {
    try {
      await navigator.share({ files: [file], title: 'UMSHA Run Fest 2027', text: message.textContent });
    } catch (error) {
      if (error.name !== 'AbortError') status.textContent = 'Descarga tu foto para compartirla desde tu galería.';
    }
  });
  select('#copy-message').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(message.textContent);
      status.textContent = 'Mensaje copiado.';
    } catch {
      window.getSelection().selectAllChildren(message);
      status.textContent = 'Copia el texto seleccionado para incluirlo en tu publicación.';
    }
  });
  select('#edit-photo').addEventListener('click', () => {
    showEditor();
    preview.focus({ preventScroll: true });
  });
  select('#new-photo').addEventListener('click', () => {
    resetEditor();
    select('#choose-photo').focus({ preventScroll: true });
  });

  dialog.addEventListener('close', () => {
    resetEditor();
    cancelAnimationFrame(pendingDraw);
    pendingDraw = 0;
    preview.width = overlay.width = 0;
  });
  return () => {
    select('#studio-loading').hidden = true;
    studio.hidden = false;
    resetEditor();
  };
};
