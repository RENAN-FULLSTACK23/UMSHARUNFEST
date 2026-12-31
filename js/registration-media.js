(() => {
  const dialog = window.frameElement?.closest('#registration-dialog');
  if (dialog) {
    document.documentElement.classList.add('registration-embedded');
    const declaration = document.getElementById('dj-dialog');
    const close = dialog.querySelector('#close-registration');
    // Solo el diálogo que está en primer plano debe mostrar su botón de cierre.
    new MutationObserver(() => { close.hidden = declaration.open; })
      .observe(declaration, { attributes: true, attributeFilter: ['open'] });
    document.getElementById('return-event').addEventListener('click', event => {
      event.preventDefault();
      dialog.close();
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.fullscreenElement && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        dialog.close();
      }
    });
  }

  const mosaic = document.getElementById('registration-photos');
  const photos = [];
  const position = document.getElementById('gallery-position');
  const playback = document.getElementById('gallery-playback');
  const video = document.getElementById('registration-video');
  const cover = document.querySelector('.cover-photos');
  const success = document.getElementById('registration-success');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const total = 6;
  let first = 0;
  let playing = !motion.matches;
  let visible = false;
  let timer;

  function photoAt(i, image = new Image()) {
    if (!photos[i]) {
      image.alt = 'Foto ' + (i + 1) + ' del UMSHA RUN FEST';
      image.fetchPriority = 'low';
      photos[i] = carouselPhotos.load(image, i + 1).then(async loaded => {
        if (!loaded) {
          photos[i] = null;
          return null;
        }
        await image.decode().catch(() => {});
        return image;
      });
    }
    return photos[i];
  }
  [...mosaic.children].forEach((image, i) => photoAt(i, image));
  function preloadNext() {
    if (visible && playing && success.hidden) photoAt((first + mosaic.children.length) % total);
  }
  async function move(step) {
    first = (first + step + total) % total;
    const requested = first;
    position.textContent = (first + 1) + ' / ' + total;
    // Mantener el collage anterior visible hasta tener las tres fotos listas.
    const images = await Promise.all([0, 1, 2].map(i => photoAt((requested + i) % total)));
    if (first !== requested || !images.every(Boolean)) return;
    mosaic.replaceChildren(...images);
    preloadNext();
  }

  function startTimer() {
    clearInterval(timer);
    if (visible && playing && success.hidden) timer = setInterval(() => {
      if ([...cover.children].every(photo => photo.naturalWidth)) cover.classList.toggle('alternate');
      move(1);
    }, 4000);
    preloadNext();
    playback.textContent = playing ? 'Pausar' : 'Reproducir';
    playback.setAttribute('aria-label', playback.textContent + ' la portada y el collage');
  }

  let videoInView = false;
  let resumeVideo = false;
  function updateVideo() {
    if (success.hidden) return;
    if (!visible || !videoInView) {
      if (!video.paused) {
        resumeVideo = true;
        video.pause();
      }
    } else if (resumeVideo) {
      resumeVideo = false;
      video.play().catch(() => {});
    }
  }
  new IntersectionObserver(([entry]) => {
    videoInView = entry.intersectionRatio >= .7;
    updateVideo();
  }, { threshold: .7 }).observe(video);

  function updateVisibility() {
    visible = !document.hidden && (!dialog || dialog.open);
    updateVideo();
    startTimer();
  }

  document.addEventListener('registration-complete', () => {
    startTimer();
    cover.classList.remove('alternate');
    video.preload = 'metadata';
    video.src = video.dataset.src;
    resumeVideo = !motion.matches;
    updateVideo();
  });
  document.addEventListener('registration-restart', () => {
    resumeVideo = false;
    video.pause();
    video.removeAttribute('src');
    video.load();
    cover.classList.remove('alternate');
    startTimer();
  });

  for (const [id, step] of [['gallery-prev', -1], ['gallery-next', 1]]) {
    document.getElementById(id).addEventListener('click', () => {
      move(step);
      startTimer();
    });
  }
  playback.addEventListener('click', () => {
    playing = !playing;
    startTimer();
  });
  motion.addEventListener('change', () => {
    playing = !motion.matches;
    if (motion.matches) {
      resumeVideo = false;
      video.pause();
    }
    startTimer();
  });
  document.addEventListener('visibilitychange', updateVisibility);
  dialog?.addEventListener('registration-open', updateVisibility);
  dialog?.addEventListener('close', updateVisibility);
  updateVisibility();
})();
