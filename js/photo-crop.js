window.PhotoCrop = class PhotoCrop {
  #canvas;
  #onChange;
  #image = null;
  #photoHeight = 1;
  #enabled = true;
  #pointers = new Map();
  #turns = 0;
  #zoom = 1;
  #initial = true;
  // Desplazamiento del centro como fracción del ancho y alto de la foto girada.
  #x = 0;
  #y = 0;

  constructor(canvas, onChange) {
    this.#canvas = canvas;
    this.#onChange = onChange;
    canvas.addEventListener('pointerdown', event => {
      if (!this.#enabled || !this.#image || event.button !== 0 || this.#pointers.size >= 2) return;
      canvas.setPointerCapture(event.pointerId);
      this.#pointers.set(event.pointerId, event);
    });
    canvas.addEventListener('pointermove', event => this.#move(event));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      canvas.addEventListener(type, event => this.#pointers.delete(event.pointerId));
    }
    canvas.addEventListener('wheel', event => {
      if (!this.#enabled || !this.#image || !event.deltaY) return;
      event.preventDefault();
      const rate = [0.002, 0.05, 0.3][event.deltaMode] || 0.002;
      const factor = Math.exp(Math.max(-1, Math.min(1, -event.deltaY * rate)));
      this.#transform(this.#zoom * factor, this.#point(canvas.getBoundingClientRect(), event));
    }, { passive: false });
    canvas.addEventListener('keydown', event => {
      if (!this.#enabled || !this.#image || event.altKey || event.ctrlKey || event.metaKey) return;
      const directions = {
        ArrowLeft: [-1, 0], ArrowRight: [1, 0],
        ArrowUp: [0, -1], ArrowDown: [0, 1]
      };
      if (!Object.hasOwn(directions, event.key)) return;
      event.preventDefault();
      const [x, y] = directions[event.key];
      this.nudge(x, y, event.shiftKey);
    });
  }

  get zoom() { return this.#zoom; }

  setPhotoHeight(fraction) {
    this.#release();
    this.#photoHeight = fraction;
  }

  nudge(x, y, large = false) {
    if (!this.#enabled || !this.#image) return;
    const step = Math.min(this.#canvas.width, this.#canvas.height * this.#photoHeight) * (large ? .06 : .015);
    this.#pan(x * step, y * step);
  }

  setEnabled(enabled) {
    this.#enabled = enabled;
    if (!enabled) this.#release();
  }

  setImage(image) {
    this.#release();
    this.#image = image;
    this.#resetView();
  }

  setZoom(value) {
    if (this.#image && Number.isFinite(Number(value))) this.#transform(Number(value));
  }

  rotate() {
    if (!this.#image) return;
    this.#initial = false;
    this.#turns = (this.#turns + 1) % 4;
    [this.#x, this.#y] = [-this.#y, this.#x];
    this.#fit();
    this.#onChange();
  }

  reset() {
    if (!this.#image) return;
    this.#resetView();
    this.#onChange();
  }

  draw(ctx) {
    if (!this.#image || !ctx.canvas.width || !ctx.canvas.height) return;
    const { width, height } = ctx.canvas;
    const { w, h } = this.#fit(width, height);
    const [dw, dh] = this.#turns % 2 ? [h, w] : [w, h];
    ctx.save();
    const visibleHeight = height * this.#photoHeight;
    ctx.beginPath();
    ctx.rect(0, 0, width, visibleHeight);
    ctx.clip();
    ctx.translate(width / 2 + this.#x * w, visibleHeight / 2 + this.#y * h);
    ctx.rotate(this.#turns * Math.PI / 2);
    ctx.drawImage(this.#image, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
  }

  #resetView() {
    this.#turns = this.#x = this.#y = 0;
    // Reservar margen de movimiento en ambos ejes desde el primer gesto.
    this.#zoom = 1.12;
    this.#initial = true;
  }

  #release() {
    for (const id of this.#pointers.keys()) {
      if (this.#canvas.hasPointerCapture(id)) this.#canvas.releasePointerCapture(id);
    }
    this.#pointers.clear();
  }

  // La misma geometría sirve para la vista previa y la descarga a resolución completa.
  #size(width, height) {
    let w = this.#image.naturalWidth || this.#image.width;
    let h = this.#image.naturalHeight || this.#image.height;
    if (this.#turns % 2) [w, h] = [h, w];
    const scale = Math.max(width / w, height / h) * this.#zoom;
    return { w: w * scale, h: h * scale };
  }

  #fit(width = this.#canvas.width, height = this.#canvas.height) {
    height *= this.#photoHeight;
    const { w, h } = this.#size(width, height);
    const limitX = Math.max(0, (w - width) / (2 * w));
    const limitY = Math.max(0, (h - height) / (2 * h));
    // En retratos, priorizar el tercio superior hasta el primer ajuste manual.
    if (this.#initial) this.#y = limitY * .6;
    this.#x = Math.max(-limitX, Math.min(limitX, this.#x));
    this.#y = Math.max(-limitY, Math.min(limitY, this.#y));
    return { w, h };
  }

  #pan(dx, dy) {
    const { w, h } = this.#fit();
    const from = { x: this.#x * w, y: this.#y * h };
    const to = { x: from.x + dx, y: from.y + dy };
    // Si un borde quedaría vacío, ampliar solo lo imprescindible para un ajuste corto.
    const needed = Math.max((this.#canvas.width + 2 * Math.abs(to.x)) / w,
      (this.#canvas.height * this.#photoHeight + 2 * Math.abs(to.y)) / h);
    const zoom = Math.max(this.#zoom, Math.min(1.25, this.#zoom * needed));
    this.#transform(zoom, from, to);
  }

  // Mantiene el mismo punto de la foto bajo el cursor o entre los dos dedos.
  #transform(zoom, from = { x: 0, y: 0 }, to = from) {
    const { w, h } = this.#fit();
    this.#initial = false;
    const oldZoom = this.#zoom, oldX = this.#x, oldY = this.#y;
    this.#zoom = Math.max(1, Math.min(4, zoom));
    const ratio = oldZoom / this.#zoom;
    this.#x += (to.x * ratio - from.x) / w;
    this.#y += (to.y * ratio - from.y) / h;
    this.#fit();
    if (oldZoom !== this.#zoom || oldX !== this.#x || oldY !== this.#y) this.#onChange();
  }

  #point(rect, a, b = a) {
    return {
      x: ((a.clientX + b.clientX) / 2 - rect.left - rect.width / 2) * this.#canvas.width / rect.width,
      y: ((a.clientY + b.clientY) / 2 - rect.top - rect.height * this.#photoHeight / 2) * this.#canvas.height / rect.height,
      distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY))
    };
  }

  #move(event) {
    if (!this.#pointers.has(event.pointerId)) return;
    const rect = this.#canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const from = this.#point(rect, ...this.#pointers.values());
    this.#pointers.set(event.pointerId, event);
    const to = this.#point(rect, ...this.#pointers.values());
    if (this.#pointers.size === 1) this.#pan(to.x - from.x, to.y - from.y);
    else this.#transform(this.#zoom * to.distance / from.distance, from, to);
  }
};
