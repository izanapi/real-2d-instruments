export const $ = (selector, root = document) => root.querySelector(selector);
export const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
export const prefs = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch { /* Private browsing and storage restrictions are harmless here. */ }
  }
};

const glyphs = {
  r:[0,0,22,25,16,16,16], e:[0,0,14,17,31,16,14], a:[0,0,14,1,15,17,15],
  l:[12,4,4,4,4,4,14], 2:[14,17,1,6,8,16,31], d:[1,1,15,17,17,17,15],
  u:[0,0,17,17,17,19,13], m:[0,0,26,21,21,21,21], s:[0,0,15,16,14,1,30],
  h:[16,16,22,25,17,17,17], k:[16,16,18,20,24,20,18]
};

export function sizeCanvas(canvas) {
  const {width, height} = canvas.getBoundingClientRect();
  const ratio = Math.min(3, window.devicePixelRatio || 1);
  const pixelWidth = Math.max(1, Math.round(width * ratio));
  const pixelHeight = Math.max(1, Math.round(height * ratio));
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return {ctx, width, height};
}

export function setupScreen(title) {
  const canvas = $('h1 canvas');
  const draw = () => {
    const {ctx, width, height} = sizeCanvas(canvas);
    ctx.clearRect(0, 0, width, height);
    const columns = [...title].reduce((n, c) => n + (c === ' ' ? 3 : 6), -1);
    const pitch = Math.min(3.7, width / columns);
    const radius = pitch * .38;
    const top = (height - 6 * pitch) / 2;
    let offset = 0;
    ctx.fillStyle = '#1b212d';
    for (const c of title) {
      glyphs[c]?.forEach((mask, row) => {
        for (let col = 0; col < 5; col++) if (mask & (16 >> col)) {
          ctx.beginPath();
          ctx.arc((offset + col) * pitch + radius, top + row * pitch, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      offset += c === ' ' ? 3 : 6;
    }
  };
  new ResizeObserver(draw).observe(canvas);
  draw();
  for (const type of ['gesturestart','gesturechange','gestureend','dblclick','contextmenu']) {
    document.addEventListener(type, event => event.preventDefault(), {passive:false});
  }
  document.addEventListener('wheel', event => {
    if (event.ctrlKey || event.metaKey) event.preventDefault();
  }, {passive:false});
}

export function bindTempo(button, input, apply) {
  let drag = null;
  button.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    drag = {id:event.pointerId, x:event.clientX, y:event.clientY, bpm:input(), axis:null};
    button.setPointerCapture(event.pointerId);
  });
  button.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const x = event.clientX - drag.x;
    const y = drag.y - event.clientY;
    if (!drag.axis && Math.max(Math.abs(x), Math.abs(y)) < 5) return;
    drag.axis ??= Math.abs(x) >= Math.abs(y) ? 'x' : 'y';
    apply(drag.bpm + Math.round((drag.axis === 'x' ? x : y) / 2));
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    button.addEventListener(type, event => { if (drag?.id === event.pointerId) drag = null; });
  }
  button.addEventListener('keydown', event => {
    const delta = {ArrowRight:1, ArrowUp:1, ArrowLeft:-1, ArrowDown:-1}[event.key];
    if (delta) { event.preventDefault();apply(input() + delta); }
  });
}
