(() => {
  const dialog = window.frameElement?.closest('#registration-dialog');
  if (dialog) {
    document.documentElement.classList.add('registration-embedded');
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.fullscreenElement && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        dialog.close();
      }
    });
  }

  const mosaic = document.getElementById('registration-photos');
  const upcoming = new Image();
  upcoming.fetchPriority = 'low';
  const position = document.getElementById('gallery-position');
  const playback = document.getElementById('gallery-playback');
  const video = document.getElementById('registration-video');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const total = 6;
  let first = 0;
  let playing = !motion.matches;
  let resumeVideo = !motion.matches;
  let visible = false;
  let timer;

  function source(number) {
    return 'ImagenesApoyo/CarruselPC/hero-' + number + '.jpg';
  }
  function preloadNext() {
    if (visible && playing) upcoming.src = source((first + mosaic.children.length) % total + 1);
  }
  function move(step) {
    first = (first + step + total) % total;
    // Conservar las dos fotos ya visibles y cargar únicamente la que entra en el collage.
    const image = step > 0 ? mosaic.firstElementChild : mosaic.lastElementChild;
    const number = (first + (step > 0 ? mosaic.children.length - 1 : 0)) % total + 1;
    if (step > 0) mosaic.append(image);
    else mosaic.prepend(image);
    image.src = source(number);
    image.alt = 'Foto ' + number + ' del UMSHA RUN FEST';
    position.textContent = (first + 1) + ' / ' + total;
    preloadNext();
  }

  function startTimer() {
    clearInterval(timer);
    if (visible && playing) timer = setInterval(() => move(1), 4000);
    preloadNext();
    playback.textContent = playing ? 'Pausar' : 'Reproducir';
    playback.setAttribute('aria-label', playback.textContent + ' el carrusel');
  }

  function updateVisibility() {
    const next = !document.hidden && (!dialog || dialog.open);
    if (visible && !next) {
      resumeVideo = !video.paused;
      video.pause();
    } else if (!visible && next && resumeVideo) {
      video.play().catch(() => {});
    }
    visible = next;
    startTimer();
  }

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
