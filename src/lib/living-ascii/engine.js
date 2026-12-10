// Embeddable driver for living-ascii (replaces the upstream main.js, which
// owned the whole page and exported video). One instance renders one image
// into one canvas: live loop, mode switch, pause, and a full teardown so a
// React view can mount and unmount it freely without leaking WebGL contexts.
import * as THREE from 'three';
import { loadImage, deriveMaps } from './maps.js';
import { buildField } from './field.js';
import { makePost } from './post.js';

export { loadImage };

export const MODES = ['ascii', 'flow'];

// Tuned for ceramics: the upstream defaults are made for grass, where long,
// loose strands are the point. On a vessel they smear the silhouette, so
// strands are shorter and sway less: the surface shimmers, the form holds.
// Shorter strands also leave more gaps, so the layer underneath is lifted
// close to the photo's own brightness instead of reading as dark specks.
export const CERAMIC_PRESET = { amp: 0.65, length: 0.5, density: 1.2, ground: 0.9, light: 130 };

const rad = (deg) => (deg * Math.PI) / 180;
const even = (v) => Math.max(2, Math.round(v / 2) * 2);

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch {
    return false;
  }
}

// Cut the largest w:h window out of the image, placed by focus (0–1 each way).
function cropTo(img, aspect, [fx = 0.5, fy = 0.5] = []) {
  let w = img.width, h = img.height;
  if (Math.abs(w / h - aspect) < 0.005) return img;
  if (w / h > aspect) w = Math.round(h * aspect); else h = Math.round(w / aspect);
  const clamp = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5);
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  cv.getContext('2d').drawImage(img, (img.width - w) * clamp(fx), (img.height - h) * clamp(fy), w, h, 0, 0, w, h);
  return cv;
}

/**
 * opts: {
 *   image        HTMLImageElement (already loaded, CORS-clean)
 *   width,height output size in px (canvas backing store; 5×7 px per glyph)
 *   mode         'ascii' | 'flow'
 *   amp, length, density, light (deg), wind (deg | 'auto'), loop (s)
 *   still        null to animate, or a loop phase 0–1 to render one frame
 *   focus        [x, y] crop focus when width:height differs from the image
 * }
 */
export function createLivingAscii(canvas, opts) {
  const o = { ...CERAMIC_PRESET, mode: 'ascii', loop: 12, still: null, wind: 'auto', ...opts };
  const W = even(o.width), H = even(o.height);
  const image = cropTo(o.image, W / H, o.focus);
  const maps = deriveMaps(image);
  const wind = o.wind === 'auto' || o.wind == null ? maps.dominant : rad(Number(o.wind));

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);

  const field = buildField(renderer, {
    image, maps, width: W, height: H, wind,
    light: rad(o.light), amp: o.amp, density: o.density, length: o.length, ground: o.ground,
  });
  const post = makePost(renderer, W, H, field);

  let mode = MODES.includes(o.mode) ? o.mode : 'ascii';
  let raf = 0, frame = 0, disposed = false;
  let paused = o.still != null;
  // phase is kept as elapsed seconds so pause/resume carries on where it was
  let elapsed = (o.still ?? 0) * o.loop, last = 0;
  const phase = () => ((elapsed % o.loop) + o.loop) % o.loop / o.loop;

  const draw = () => {
    field.update(phase());
    post.renderScene(frame++);
    post.output(mode);
  };
  const tick = (now) => {
    raf = 0;
    if (disposed || paused) return;
    // clamp the step so a backgrounded tab resumes smoothly instead of jumping
    elapsed += Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    draw();
    raf = requestAnimationFrame(tick);
  };
  const start = () => {
    if (raf || disposed) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  };

  draw();
  if (!paused) start();

  return {
    width: W,
    height: H,
    strands: field.count,
    get mode() { return mode; },
    setMode(m) {
      if (!MODES.includes(m) || m === mode) return;
      mode = m;
      if (paused && !disposed) draw();
    },
    get paused() { return paused; },
    pause() {
      paused = true;
      cancelAnimationFrame(raf);
      raf = 0;
    },
    play() {
      paused = false;
      start();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      post.dispose();
      field.dispose();
      renderer.dispose();
      // browsers cap live WebGL contexts (~16); release ours right away
      renderer.forceContextLoss();
    },
  };
}
