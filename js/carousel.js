// Las fotos sin una extensión indicada son JPG. Los números empiezan en 1.
const carouselPhotos = (() => {
  const desktop = {
    prefix: 'ImagenesApoyo/CarruselPC/hero-',
    count: 13,
    formats: { 1: 'webp', 2: 'webp', 12: 'png' }
  };
  const mobile = {
    prefix: 'ImagenesApoyo/CarruselMovil/hero-movil-',
    count: 11,
    formats: { 1: 'webp', 10: 'webp', 11: 'png' }
  };

  function sources(group, number) {
    const preferred = group.formats[number] || 'jpg';
    const formats = new Set([preferred, 'webp', 'jpg']);
    return [...formats].map(format => `${group.prefix}${number}.${format}`);
  }

  // Probar otra extensión solo en caso de error. En móvil, usar PC como último recurso.
  function load(image, number, useMobile = false) {
    const urls = sources(desktop, number);
    if (useMobile) urls.unshift(...sources(mobile, number));
    return new Promise(resolve => {
      function finish(ok) {
        image.onload = image.onerror = null;
        resolve(ok);
      }
      image.onload = () => finish(true);
      image.onerror = () => {
        if (urls.length) image.src = urls.shift();
        else finish(false);
      };
      image.src = urls.shift();
    });
  }

  return { count: useMobile => (useMobile ? mobile : desktop).count, load };
})();
