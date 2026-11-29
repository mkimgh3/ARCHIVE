// The plinko renderer: a 2D canvas world (vector-display look: glowing strokes on black) at devicePixelRatio (cap 2),
// fed through one WebGL2 post pass: bloom, a faint colour fringe, soft scanlines, fine grain, vignette, a touch of
// softness and a light phosphor afterglow. Falls back to the plain 2D canvas when WebGL2 is missing.
// Also: the camera ({ x, y, span }, span = world height on screen), text helpers in both fonts, palette, styles.
(() => {
'use strict';
const AF = (window.AF = window.AF || {});
const U = AF.util, { clamp, lerp, TAU } = U;

const SANS = '"Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif';
const MONO = '"VT323", "Lucida Console", Consolas, monospace';
const FONTS = { sans: SANS, mono: MONO };
// the palette (PLAN.md §3)
const COL = {
  bg: '#000000', text: '#fff4e4', textSoft: '#eadfcd', sub: '#c4b7a4', mute: '#8a8174',
  draft: '#6d6a64', green: '#93f2c9', user: '#aab4c8', level: '#6f665a',
  wall: '#4a4239', rain: '#b39f82', token: '#fff4e4',
};
// word styles for sentence lines (stage.js Line) and anywhere else
const STYLE = {
  normal: { color: COL.textSoft, glow: 0 },
  prompt: { color: COL.textSoft, glow: 0 },
  lit: { color: COL.text, glow: 1 },
  draft: { color: COL.draft, glow: 0 },
  correct: { color: COL.green, glow: 0.8 },
  user: { color: COL.user, glow: 0 },
  dim: { color: COL.mute, glow: 0 },
};
AF.FONTS = FONTS; AF.COL = COL; AF.STYLE = STYLE;

// ---------- text measuring (em widths, cached) ----------
const mctx = document.createElement('canvas').getContext('2d');
const mcache = new Map();
function fontStr(font, weight, px) { return `${weight} ${px}px ${FONTS[font] || font}`; }
// width of s in ems (multiply by the font size)
function measure(s, font = 'sans', weight = 300) {
  const k = font + weight + '|' + s; let m = mcache.get(k);
  if (m === undefined) { mctx.font = fontStr(font, weight, 100); m = mctx.measureText(s).width / 100; mcache.set(k, m); if (mcache.size > 6000) mcache.clear(); }
  return m;
}
AF.measure = measure;
// once the web font arrives, widths change: drop the cache
if (document.fonts && document.fonts.load) {
  document.fonts.load('20px "VT323"').then(() => mcache.clear()).catch(() => {});
  if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => mcache.clear());
}

// ---------- camera ----------
// A target is { x, y, span } or { x, y, w, h }: the view shows at least w wide and h (or span) high, kept as the window
// changes shape. Tweens ease the zoom in log space and keep the zoom's fixed point still, like a real dolly-zoom.
class Camera {
  constructor() { this.x = 0; this.y = 0; this.span = 14; this.aspect = 1; this.tw = null; this.fit = null; this.speed = 0; this._p = null; }
  spanOf(t) { let s = t.span ?? t.h ?? 0; if (t.w) s = Math.max(s, t.w / this.aspect); return s || this.span; }
  set(t) { this.tw = null; if (t.x !== undefined) this.x = t.x; if (t.y !== undefined) this.y = t.y; this.span = this.spanOf(t); this.fit = t.w || t.h || t.span ? { ...t } : null; this._p = null; this.jumped = true; return this; }
  // tween to target over dur seconds; returns a handle { done }
  to(t, dur = 1.6, ease = U.ease.io) {
    if (!dur) { this.set(t); return { done: true }; }
    this.tw = { from: { x: this.x, y: this.y, span: this.span }, to: { ...t }, t: 0, dur, ease, h: { done: false } };
    return this.tw.h;
  }
  fitWidth(w) { return w / this.aspect; }   // the span that shows w world units across
  get moving() { return !!this.tw; }
  update(dt) {
    const tw = this.tw;
    if (tw) {
      tw.t += dt;
      const k = tw.ease(clamp(tw.t / tw.dur)), s0 = tw.from.span, s1 = this.spanOf(tw.to);
      const x1 = tw.to.x ?? tw.from.x, y1 = tw.to.y ?? tw.from.y, ls = Math.log(s1 / s0), s = s0 * Math.exp(ls * k);
      let u = k;
      if (Math.abs(ls) > 0.02) { const uf = (s0 - s) / (s0 - s1), wg = clamp((Math.abs(ls) - 0.02) / 0.35); u = lerp(k, uf, wg); }
      this.x = lerp(tw.from.x, x1, u); this.y = lerp(tw.from.y, y1, u); this.span = s;
      if (tw.t >= tw.dur) { this.tw = null; this.fit = tw.to.w || tw.to.h || tw.to.span ? { ...tw.to } : null; tw.h.done = true; }
    } else if (this.fit) this.span = this.spanOf(this.fit);
    // how fast the picture is moving (screen heights per second), for the afterglow switch
    const p = this._p;
    if (p && dt > 0) this.speed = (Math.hypot(this.x - p.x, this.y - p.y) / this.span + Math.abs(Math.log(this.span / p.span))) / dt;
    else this.speed = 0;
    this._p = { x: this.x, y: this.y, span: this.span };
  }
  state() { return { x: this.x, y: this.y, span: this.span }; }
}
AF.Camera = Camera;

// ---------- WebGL2 post ----------
const VS = `#version 300 es
out vec2 vUv;
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FS_DOWN = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uT; uniform vec2 uPx; uniform float uKnee;
void main(){
  vec3 c = texture(uT, vUv + uPx * vec2(-1.0, -1.0)).rgb + texture(uT, vUv + uPx * vec2(1.0, -1.0)).rgb
         + texture(uT, vUv + uPx * vec2(-1.0, 1.0)).rgb + texture(uT, vUv + uPx * vec2(1.0, 1.0)).rgb;
  c *= 0.25;
  if (uKnee > 0.0) { float l = dot(c, vec3(0.3, 0.59, 0.11)); c *= 0.25 + 0.75 * smoothstep(0.0, uKnee, l); }
  o = vec4(c, 1.0);
}`;
const FS_BLUR = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uT; uniform vec2 uDir;
void main(){
  vec3 c = texture(uT, vUv).rgb * 0.2270270270;
  c += (texture(uT, vUv + uDir * 1.3846153846).rgb + texture(uT, vUv - uDir * 1.3846153846).rgb) * 0.3162162162;
  c += (texture(uT, vUv + uDir * 3.2307692308).rgb + texture(uT, vUv - uDir * 3.2307692308).rgb) * 0.0702702703;
  o = vec4(c, 1.0);
}`;
const FS_PERS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uCur, uPrev; uniform float uDecay;
void main(){ o = vec4(max(texture(uCur, vUv).rgb, texture(uPrev, vUv).rgb * uDecay), 1.0); }`;
const FS_FINAL = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uSrc, uB1, uB2, uB3, uPers, uHalf;
uniform vec2 uRes;
uniform float uDpr, uTime, uAmount, uFade, uBloom, uTrail, uScan, uGrain, uVig, uFringe, uSoft;
float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main(){
  vec2 px = 1.0 / uRes;
  float fr = uFringe * uDpr * uAmount, sf = uSoft * uDpr * 0.5 * uAmount;
  vec3 raw = texture(uSrc, vUv).rgb;
  float g = (texture(uSrc, vUv + vec2(sf, sf) * px).g + texture(uSrc, vUv + vec2(-sf, sf) * px).g
           + texture(uSrc, vUv + vec2(sf, -sf) * px).g + texture(uSrc, vUv + vec2(-sf, -sf) * px).g) * 0.25;
  float r = (texture(uSrc, vUv + vec2(fr, sf) * px).r + texture(uSrc, vUv + vec2(fr, -sf) * px).r) * 0.5;
  float b = (texture(uSrc, vUv + vec2(-fr, sf) * px).b + texture(uSrc, vUv + vec2(-fr, -sf) * px).b) * 0.5;
  vec3 c = vec3(r, g, b);
  // bloom in three widths, warmed toward the opening's glow (rgba(255,214,160) / rgba(255,180,110))
  vec3 b1 = texture(uB1, vUv).rgb, b2 = texture(uB2, vUv).rgb, b3 = texture(uB3, vUv).rgb;
  vec3 bl = (b1 * 0.62 + b2 * 0.55 * vec3(1.0, 0.86, 0.68) + b3 * 0.5 * vec3(1.0, 0.74, 0.52)) * uBloom;
  // phosphor afterglow: whatever was brighter a moment ago, fading
  vec3 tr = max(texture(uPers, vUv).rgb - texture(uHalf, vUv).rgb, 0.0) * uTrail * vec3(1.0, 0.85, 0.66);
  vec3 col = c + (bl + tr) * (1.0 - 0.55 * clamp(c, 0.0, 1.0));   // screen-like: glow around, not on top
  // soft scanlines, ~3 CSS px pitch; bright lines run a little fatter
  float lum = clamp(dot(col, vec3(0.3, 0.59, 0.11)), 0.0, 1.0);
  float s = 0.5 + 0.5 * cos(6.2831853 * (gl_FragCoord.y / uDpr) / 3.0);
  col *= (1.0 - uScan * (1.0 - s) * (1.0 - 0.45 * lum)) * (1.0 + uScan * 0.42);
  vec2 q = vUv * 2.0 - 1.0;
  col *= 1.0 - uVig * 0.36 * pow(clamp(length(q * vec2(0.85, 0.95)), 0.0, 1.5), 3.0);
  col += (h2(gl_FragCoord.xy + fract(uTime * 7.31) * 811.0) - 0.5) * uGrain;
  col = mix(raw, col, uAmount);
  col *= 1.0 - uFade;
  o = vec4(max(col, 0.0), 1.0);
}`;

// streak: the short trail drawn behind every moving ball and token (0 off, 1 normal); it is geometry, not afterglow
const POST_DEFAULT = { amount: 1, bloom: 1, trail: 0.55, scan: 0.15, grain: 0.035, vignette: 1, fringe: 0.6, soft: 0.5, fade: 0, streak: 1 };
AF.POST_DEFAULT = POST_DEFAULT;

// how much of an endless field shows d world units past the board's side: full near it, gone at the far end
const STREAK_N = 7;   // streak samples kept per body (1/60 s apart)
function extFade(b, d) { const e = b.ext || 1, t = clamp((d - e * 0.35) / (e * 0.65)); return 1 - t * t * (3 - 2 * t); }
class Renderer {
  constructor(o = {}) {
    this.W = 1; this.H = 1; this.dpr = 1; this.cw = 0; this.ch = 0;
    this.src = document.createElement('canvas');
    this.ctx = this.src.getContext('2d', { alpha: false });   // always filled black: opaque avoids premultiply work
    this.post = { ...POST_DEFAULT };
    this.view = { x: 0, y: 0, span: 14, ppu: 1 };
    this.camSpeed = 0; this.time = 0; this.maxPx = o.maxPx ?? 3.6e6; this.dprCap = o.dprCap ?? 1.5; this.qScale = 1;   // qScale: lowered by the stage if frames run slow
    this.gl = null; this.canvas = this.src;
    if (!o.noGL) {
      const cv = document.createElement('canvas');
      let gl = null;
      try { gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: !!o.preserve, powerPreference: 'high-performance' }); } catch (e) { gl = null; }
      if (gl && this._initGL(gl)) {
        this.gl = gl; this.canvas = cv;
        cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this._lost(); }, false);
      }
    }
    this.canvas.id = o.id ?? 'pl';
    this._bk = []; this._dots = new Map();
  }
  // ---- setup ----
  _initGL(gl) {
    try {
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      const vs = sh(gl.VERTEX_SHADER, VS);
      const prog = (fs, names) => {
        const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
        const u = {}; for (const n of names) u[n] = gl.getUniformLocation(p, n); return { p, u };
      };
      this.P = {
        down: prog(FS_DOWN, ['uT', 'uPx', 'uKnee']),
        blur: prog(FS_BLUR, ['uT', 'uDir']),
        pers: prog(FS_PERS, ['uCur', 'uPrev', 'uDecay']),
        fin: prog(FS_FINAL, ['uSrc', 'uB1', 'uB2', 'uB3', 'uPers', 'uHalf', 'uRes', 'uDpr', 'uTime', 'uAmount', 'uFade', 'uBloom', 'uTrail', 'uScan', 'uGrain', 'uVig', 'uFringe', 'uSoft']),
      };
      this.vao = gl.createVertexArray();
      this.srcTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return true;
    } catch (e) { console.warn('plinko: WebGL2 post unavailable, using plain 2D', e); return false; }
  }
  _lost() {
    // fall back to the plain 2D canvas in place of the GL one
    const old = this.canvas; this.gl = null; this.canvas = this.src; this.src.id = old.id; this.src.style.cssText = old.style.cssText;
    if (old.parentNode) old.parentNode.replaceChild(this.src, old);
    this.cw = 0; this.resize(this.W, this.H);
  }
  _fbo(w, h) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    return { t, f, w, h };
  }
  resize(W, H) {
    W = Math.max(1, Math.round(W)); H = Math.max(1, Math.round(H));
    // the same cap as the opening (1.5), a pixel budget (a 1080p projector or a laptop at 1.5 fits; only a 4K screen
    // goes below 1 px per CSS px, where the CRT post hides it), and the stage's adaptive quality scale
    let dpr = Math.min(window.devicePixelRatio || 1, this.dprCap) * this.qScale;
    if (W * H * dpr * dpr > this.maxPx) dpr = Math.sqrt(this.maxPx / (W * H));
    const cw = Math.round(W * dpr), ch = Math.round(H * dpr);
    this.W = W; this.H = H;
    if (cw === this.cw && ch === this.ch) return false;
    this.dpr = cw / W; this.cw = cw; this.ch = ch;
    this.src.width = cw; this.src.height = ch;
    if (this.gl) {
      const gl = this.gl; this.canvas.width = cw; this.canvas.height = ch;
      if (this.F) for (const k in this.F) { gl.deleteTexture(this.F[k].t); gl.deleteFramebuffer(this.F[k].f); }
      const d = (n) => [Math.max(1, Math.round(cw / n)), Math.max(1, Math.round(ch / n))];
      this.F = { half: this._fbo(...d(2)), pA: this._fbo(...d(2)), pB: this._fbo(...d(2)), q1: this._fbo(...d(4)), q2: this._fbo(...d(4)), e1: this._fbo(...d(8)), e2: this._fbo(...d(8)), s1: this._fbo(...d(16)), s2: this._fbo(...d(16)) };
    }
    return true;
  }
  clearTrails() { this._clearPers = true; this._streakGen = (this._streakGen || 0) + 1; }
  // ---- frame ----
  begin(cam) {
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.filter = 'none';
    c.fillStyle = '#000'; c.fillRect(0, 0, this.cw, this.ch);
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.lineCap = 'round'; c.lineJoin = 'round';
    const v = this.view; v.x = cam.x; v.y = cam.y; v.span = cam.span; v.ppu = this.H / cam.span;
    v.x0 = v.x - this.W / 2 / v.ppu; v.x1 = v.x + this.W / 2 / v.ppu; v.y0 = v.y - this.H / 2 / v.ppu; v.y1 = v.y + this.H / 2 / v.ppu;
  }
  end(time = 0, dt = 1 / 60) {
    this.time = time;
    const P = this.post;
    if (!this.gl) {   // plain 2D: only the fade
      if (P.fade > 0.001) { const c = this.ctx; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = clamp(P.fade); c.fillStyle = '#000'; c.fillRect(0, 0, this.cw, this.ch); c.globalAlpha = 1; }
      return;
    }
    const gl = this.gl, F = this.F;
    gl.bindVertexArray(this.vao);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const pass = (prog, target, setup) => {
      gl.useProgram(prog.p);
      if (target) { gl.bindFramebuffer(gl.FRAMEBUFFER, target.f); gl.viewport(0, 0, target.w, target.h); }
      else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.cw, this.ch); }
      setup(prog.u);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const tex = (unit, t, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); };
    const down = (srcT, sw, sh, dst, knee) => pass(this.P.down, dst, (u) => { tex(0, srcT, u.uT); gl.uniform2f(u.uPx, 1 / sw, 1 / sh); gl.uniform1f(u.uKnee, knee); });
    const blur = (a, b, spread) => {
      pass(this.P.blur, b, (u) => { tex(0, a.t, u.uT); gl.uniform2f(u.uDir, spread / a.w, 0); });
      pass(this.P.blur, a, (u) => { tex(0, b.t, u.uT); gl.uniform2f(u.uDir, 0, spread / a.h); });
    };
    const sp = this.dpr / 2;
    down(this.srcTex, this.cw, this.ch, F.half, 0);
    down(F.half.t, F.half.w, F.half.h, F.q1, 0.32);
    blur(F.q1, F.q2, sp);
    down(F.q1.t, F.q1.w, F.q1.h, F.e1, 0);
    blur(F.e1, F.e2, sp);
    down(F.e1.t, F.e1.w, F.e1.h, F.s1, 0);
    blur(F.s1, F.s2, sp);
    // afterglow: off (and flushed) while the camera moves fast
    // decay by the real time since the last rendered frame (frames may be skipped), flushed on jumps
    const fast = clamp((this.camSpeed - 0.35) / 0.5);
    const gap = this._lastT === undefined ? 1 : time - this._lastT;
    this._lastT = time;
    const el = Math.max(dt, gap);
    const decay = this._clearPers || gap < 0 || el > 0.1 ? 0 : Math.pow(0.78, el * 60) * (1 - fast);
    this._clearPers = false;
    pass(this.P.pers, F.pB, (u) => { tex(0, F.half.t, u.uCur); tex(1, F.pA.t, u.uPrev); gl.uniform1f(u.uDecay, decay); });
    [F.pA, F.pB] = [F.pB, F.pA];
    pass(this.P.fin, null, (u) => {
      tex(0, this.srcTex, u.uSrc); tex(1, F.q1.t, u.uB1); tex(2, F.e1.t, u.uB2); tex(3, F.s1.t, u.uB3); tex(4, F.pA.t, u.uPers); tex(5, F.half.t, u.uHalf);
      gl.uniform2f(u.uRes, this.cw, this.ch); gl.uniform1f(u.uDpr, this.dpr); gl.uniform1f(u.uTime, time);
      gl.uniform1f(u.uAmount, clamp(P.amount)); gl.uniform1f(u.uFade, clamp(P.fade)); gl.uniform1f(u.uBloom, P.bloom);
      gl.uniform1f(u.uTrail, P.trail * (1 - fast)); gl.uniform1f(u.uScan, P.scan); gl.uniform1f(u.uGrain, P.grain);
      gl.uniform1f(u.uVig, P.vignette); gl.uniform1f(u.uFringe, P.fringe); gl.uniform1f(u.uSoft, P.soft);
    });
  }
  // ---- coordinates ----
  X(x) { return this.W / 2 + (x - this.view.x) * this.view.ppu; }
  Y(y) { return this.H / 2 - (y - this.view.y) * this.view.ppu; }
  toScreen(x, y) { return { x: this.X(x), y: this.Y(y) }; }
  toWorld(sx, sy) { const v = this.view; return { x: v.x + (sx - this.W / 2) / v.ppu, y: v.y - (sy - this.H / 2) / v.ppu }; }
  get ppu() { return this.view.ppu; }
  inView(x, y, pad = 0) { const v = this.view; return x > v.x0 - pad && x < v.x1 + pad && y > v.y0 - pad && y < v.y1 + pad; }
  // ---- primitives (world units unless named screen*) ----
  line(x1, y1, x2, y2, o = {}) {
    const c = this.ctx; c.save(); c.globalAlpha = o.alpha ?? 1; c.strokeStyle = o.color || COL.textSoft;
    c.lineWidth = o.px ?? Math.max(o.minPx ?? 1, (o.width ?? 0.02) * this.view.ppu);
    c.beginPath(); c.moveTo(this.X(x1), this.Y(y1)); c.lineTo(this.X(x2), this.Y(y2)); c.stroke(); c.restore();
  }
  // polyline / polygon through world points [[x, y], …]
  path(pts, o = {}) {
    if (!pts.length) return;
    const c = this.ctx; c.save(); c.globalAlpha = o.alpha ?? 1;
    c.beginPath(); c.moveTo(this.X(pts[0][0]), this.Y(pts[0][1])); for (let i = 1; i < pts.length; i++) c.lineTo(this.X(pts[i][0]), this.Y(pts[i][1]));
    if (o.close) c.closePath();
    if (o.fill) { c.fillStyle = o.fill; c.fill(); }
    if (o.color || !o.fill) { c.strokeStyle = o.color || COL.textSoft; c.lineWidth = o.px ?? Math.max(o.minPx ?? 1, (o.width ?? 0.02) * this.view.ppu); c.stroke(); }
    c.restore();
  }
  dot(x, y, r, o = {}) {
    const c = this.ctx; c.save(); c.globalAlpha = o.alpha ?? 1; c.fillStyle = o.color || COL.text;
    c.beginPath(); c.arc(this.X(x), this.Y(y), Math.max(o.minPx ?? 0.6, r * this.view.ppu), 0, TAU); c.fill(); c.restore();
  }
  rect(x, y, w, h, o = {}) {   // x, y = bottom-left corner (world, y up)
    const c = this.ctx; c.save(); c.globalAlpha = o.alpha ?? 1;
    const sx = this.X(x), sy = this.Y(y + h), sw = w * this.view.ppu, sh = h * this.view.ppu;
    if (o.fill) { c.fillStyle = o.fill; c.fillRect(sx, sy, sw, sh); }
    if (o.color) { c.strokeStyle = o.color; c.lineWidth = o.px ?? 1; c.strokeRect(sx, sy, sw, sh); }
    c.restore();
  }
  // a soft round glow (radial gradient), e.g. behind a lit token or a word
  glow(x, y, r, o = {}) {
    const c = this.ctx, sx = this.X(x), sy = this.Y(y), rp = r * this.view.ppu; if (rp < 0.5) return;
    const g = c.createRadialGradient(sx, sy, 0, sx, sy, rp);
    const col = o.rgb || '255,214,160';
    g.addColorStop(0, `rgba(${col},${(o.alpha ?? 0.35).toFixed(3)})`); g.addColorStop(1, `rgba(${col},0)`);
    c.save(); c.fillStyle = g; c.fillRect(sx - rp, sy - rp, 2 * rp, 2 * rp); c.restore();
  }
  // ---- text ----
  // world-space text: size in world units; y is the baseline by default (base: 'middle' to centre)
  text(s, x, y, o = {}) { return this.screenText(s, this.X(x), this.Y(y), { ...o, size: (o.size ?? 0.5) * this.view.ppu }); }
  // screen-space text: sx, sy in CSS px, size in px. o: font ('sans'|'mono'), weight, color, alpha, align, base,
  // rot (radians, screen), sy (vertical squash), glow (0..1 extra bloom), fringe (bool)
  screenText(s, sx, sy, o = {}) {
    const size = o.size ?? 16, a = o.alpha ?? 1;
    if (a <= 0.003 || size < 1 || !s) return;
    const c = this.ctx, font = o.font || 'sans', weight = o.weight ?? (font === 'mono' ? 400 : 300);
    c.save();
    c.globalAlpha = clamp(a); c.font = fontStr(font, weight, size); c.textAlign = o.align || 'left'; c.textBaseline = o.base || 'alphabetic';
    c.translate(sx, sy); if (o.rot) c.rotate(o.rot); if (o.sy !== undefined && o.sy !== 1) c.scale(1, o.sy);
    const col = o.color || COL.textSoft, glow = o.glow || 0;
    if (glow > 0 && !this.gl) { c.shadowColor = 'rgba(255,190,120,0.55)'; c.shadowBlur = size * 0.35 * glow; }
    if (o.fringe && size > 10) {   // the opening's faint red/blue fringe, for big titles
      const f = size * 0.012; c.globalAlpha = clamp(a) * 0.35;
      c.fillStyle = 'rgb(255,90,90)'; c.fillText(s, -f, 0); c.fillStyle = 'rgb(90,170,255)'; c.fillText(s, f, 0);
      c.globalAlpha = clamp(a);
    }
    c.fillStyle = col; c.fillText(s, 0, 0);
    if (glow > 0 && this.gl) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = clamp(a) * 0.45 * glow; c.fillText(s, 0, 0); }
    c.restore();
  }
  // width in world units of s at world size (or px: pass px = true)
  measure(s, size = 0.5, font = 'sans', weight) { return measure(s, font, weight ?? (font === 'mono' ? 400 : 300)) * size; }

  // ---- flaps ----
  // draw flap-like strokes, batched by tilt colour: items have { x, y, a, hl, glow? } (world); o: { lw (world width),
  // alpha, dots (pivot dots) }. Used for boards and for any decorative flaps a scene wants.
  flaps(items, o = {}) {
    const v = this.view, ppu = v.ppu, c = this.ctx, NB = 12, NBK = 2 * NB + 1;
    const bk = this._bk;
    for (let i = 0; i < 2 * NBK; i++) { if (!bk[i]) bk[i] = { n: 0, xs: new Float32Array(256) }; bk[i].n = 0; }
    let hl0 = 0.1;
    const pad = 0.3;
    for (let i = 0; i < items.length; i++) {
      const f = items[i];
      if (f.x < v.x0 - pad || f.x > v.x1 + pad || f.y < v.y0 - pad || f.y > v.y1 + pad) continue;
      const a = f.a, hl = f.hl; hl0 = hl;
      let bi = Math.round(clamp(a / 0.85, -1, 1) * NB) + NB;
      if ((f.glow || 0) > 0.3) bi += NBK;
      const B = bk[bi];
      if ((B.n + 1) * 4 > B.xs.length) { const nx = new Float32Array(B.xs.length * 2); nx.set(B.xs); B.xs = nx; }
      const co = Math.cos(a) * hl, si = Math.sin(a) * hl, sx = this.X(f.x), sy = this.Y(f.y);
      const o4 = B.n * 4; B.xs[o4] = sx - co * ppu; B.xs[o4 + 1] = sy + si * ppu; B.xs[o4 + 2] = sx + co * ppu; B.xs[o4 + 3] = sy - si * ppu; B.n++;
    }
    const lw = Math.max(o.minPx ?? 1.3, (o.lw ?? hl0 * 0.42) * ppu);
    c.save(); c.globalAlpha = o.alpha ?? 1; c.lineCap = o.cap || 'round';
    const dots = o.dots ?? true, dlw = lw * 1.7;
    for (let pass = 0; pass < (dots && dlw > 2.4 ? 2 : 1); pass++) {
      c.lineWidth = pass ? dlw : lw;
      for (let i = 0; i < 2 * NBK; i++) {
        const B = bk[i]; if (!B.n) continue;
        c.strokeStyle = bucketColor(i, pass, NB, NBK);
        c.beginPath();
        const xs = B.xs;
        if (pass) for (let k = 0; k < B.n; k++) { const mx = (xs[4 * k] + xs[4 * k + 2]) / 2, my = (xs[4 * k + 1] + xs[4 * k + 3]) / 2; c.moveTo(mx, my); c.lineTo(mx + 0.01, my); }
        else for (let k = 0; k < B.n; k++) { c.moveTo(xs[4 * k], xs[4 * k + 1]); c.lineTo(xs[4 * k + 2], xs[4 * k + 3]); }
        c.stroke();
      }
    }
    c.restore();
  }
  // ---- boards ----
  board(b) {
    if (!b.visible || b.alpha <= 0.003) return;
    const c = this.ctx, ppu = this.view.ppu, A = b.alpha;
    // frame: side walls, slot dividers, floor (dim warm lines); open slots show a gap
    if (b.frameAlpha > 0.003) {
      c.save(); c.globalAlpha = A * b.frameAlpha; c.strokeStyle = COL.wall; c.lineWidth = Math.max(1, 0.03 * b.scale * ppu); c.lineCap = 'round';
      c.beginPath();
      // the sides only round the slots: over the field the board has no visible edge
      c.moveTo(this.X(b.left), this.Y(b.slotTop)); c.lineTo(this.X(b.left), this.Y(b.bottom));
      c.moveTo(this.X(b.right), this.Y(b.slotTop)); c.lineTo(this.X(b.right), this.Y(b.bottom));
      for (let k = 1; k < b.nb; k++) { const x = this.X(b.left + k * b.bw); c.moveTo(x, this.Y(b.slotTop)); c.lineTo(x, this.Y(b.bottom)); }
      for (let k = 0; k < b.nb; k++) if (b.floor[k].on) { c.moveTo(this.X(b.left + k * b.bw), this.Y(b.bottom)); c.lineTo(this.X(b.left + (k + 1) * b.bw), this.Y(b.bottom)); }
      c.stroke();
      // filler slots of an endless field, fading outward
      if (b.extSlots && b.extSlots.length && b.extAlpha > 0.003) {
        const v = this.view, bands = this._slotBands || (this._slotBands = Array.from({ length: 6 }, () => []));
        for (const bd of bands) bd.length = 0;
        for (const e of b.extSlots) {
          if (e.x + b.bw < v.x0 || e.x > v.x1) continue;
          const f = b.extAlpha * extFade(b, e.d * b.bw); if (f < 0.01) continue;
          bands[Math.min(5, Math.floor(f * 6))].push(e);
        }
        for (let q = 0; q < 6; q++) {
          const bd = bands[q]; if (!bd.length) continue;
          c.globalAlpha = A * b.frameAlpha * (q + 0.5) / 6; c.beginPath();
          for (const e of bd) {
            const x = e.side < 0 ? e.x : e.x + b.bw;
            c.moveTo(this.X(x), this.Y(b.slotTop)); c.lineTo(this.X(x), this.Y(b.bottom));
            c.moveTo(this.X(e.x), this.Y(b.bottom)); c.lineTo(this.X(e.x + b.bw), this.Y(b.bottom));
          }
          c.stroke();
        }
      }
      c.restore();
    }
    // lit slots: a glow rising from the floor
    for (let k = 0; k < b.nb; k++) {
      const g = Math.min(1, b.glow[k]); if (g < 0.01) continue;
      const x0 = this.X(b.left + k * b.bw), x1 = this.X(b.left + (k + 1) * b.bw), y0 = this.Y(b.bottom), y1 = this.Y(b.slotTop);
      const gr = c.createLinearGradient(0, y0, 0, y1);
      gr.addColorStop(0, `rgba(255,214,160,${(0.28 * g * A).toFixed(3)})`); gr.addColorStop(1, 'rgba(255,214,160,0)');
      c.save(); c.fillStyle = gr; c.fillRect(x0 + 1, y1, x1 - x0 - 2, y0 - y1);
      c.strokeStyle = `rgba(255,236,200,${(0.9 * g * A).toFixed(3)})`; c.lineWidth = Math.max(1.5, 0.05 * b.scale * ppu); c.beginPath(); c.moveTo(x0 + 2, y0); c.lineTo(x1 - 2, y0); c.stroke(); c.restore();
    }
    // flaps (an endless field's outer flaps fade into the dark, in bands)
    if (!b._drawItems) {
      b._drawItems = b.flaps.filter((f) => !f.ext).map((f) => f.c);
      b._extBands = [];
      if (b.ext > 0) for (let i = 0; i < 6; i++) b._extBands.push({ items: [], d: 0 });
      for (const f of b.flaps) if (f.ext) { const i = Math.min(5, Math.floor((f.d / b.ext) * 6)); b._extBands[i].items.push(f.c); b._extBands[i].d = ((i + 0.5) / 6) * b.ext; }
    }
    this.flaps(b._drawItems, { alpha: A, lw: b.fh * 2 });
    // outer bands: plain strokes (butt caps, no pivot dots); they are faded and far, and they are most of the flaps
    if (b._extBands && b.extAlpha > 0.003) for (const band of b._extBands) { const fa = extFade(b, band.d); if (fa > 0.01 && band.items.length) this.flaps(band.items, { alpha: A * b.extAlpha * fa, lw: b.fh * 2, dots: false, cap: 'butt' }); }
    // labels: VT323, reading upward in each slot; split-flap while changing
    if (b.labelAlpha > 0.003) this.labels(b);
    if (b.title) this.text(b.title, b.x, b.top + 0.18 * b.scale, { font: 'mono', size: 0.5 * b.scale, align: 'center', color: COL.sub, alpha: A });
  }
  labels(b) {
    const ppu = this.view.ppu, maxL = b.slotH * 0.86 * ppu;
    const vw = this.view;
    if (b.extSlots && b.extAlpha > 0.003) for (const e of b.extSlots) {
      if (e.cx < vw.x0 - b.bw || e.cx > vw.x1 + b.bw) continue;
      const fa = b.alpha * b.labelAlpha * b.extAlpha * extFade(b, e.d * b.bw); if (fa < 0.02 || !e.t) continue;
      const size = Math.min(b.bw * 0.62 * ppu, maxL / Math.max(1, measure(e.t, 'mono', 400))), g = Math.min(1, e.glow);
      this.screenText(e.t, this.X(e.cx), this.Y(b.bottom + b.slotH * 0.5), { font: 'mono', size, color: g > 0.05 ? mixHex(COL.sub, COL.text, g) : COL.sub, align: 'center', base: 'middle', rot: -Math.PI / 2, alpha: fa * 0.8, glow: g });
    }
    for (let k = 0; k < b.nb; k++) {
      const L = b.labels[k]; let t = L.t;
      const f = clamp(L.f, 0, 1), changing = L.f < 1 && L.f >= 0;
      if (changing && f >= 0.5 && f < 0.82) t = scramble(L.n || L.t, k, Math.floor(f * 14));
      if (!t) continue;
      const g = Math.min(1, b.glow[k]);
      let size = Math.min(b.bw * ppu * 0.66, 26 * (ppu / 40) + 4);
      const wd = measure(t, 'mono', 400) * size; if (wd > maxL) size *= maxL / wd;
      if (size < 3) continue;
      const sy = changing ? Math.max(0.04, Math.abs(Math.cos(f * Math.PI))) : 1;
      const col = g > 0.05 ? mixHex(COL.sub, COL.text, g) : COL.sub;
      this.screenText(t, this.X(b.binX(k)), this.Y(b.bottom + b.slotH * 0.5), { font: 'mono', size, color: col, align: 'center', base: 'middle', rot: -Math.PI / 2, sy, alpha: b.alpha * b.labelAlpha * (0.82 + 0.18 * g), glow: g });
    }
  }
  // ---- bodies ----
  bodies(phys, o = {}) {
    const c = this.ctx, ppu = this.view.ppu, v = this.view;
    // rain: small dim warm dots, one path per colour
    const groups = this._dots; groups.forEach((g) => (g.length = 0));
    const toks = [];
    for (const b of phys.balls) {
      if (!b.alive || b.hide) continue;
      if (b.kind === 1) { toks.push(b); continue; }
      if (b.x < v.x0 - 0.2 || b.x > v.x1 + 0.2 || b.y < v.y0 - 0.2 || b.y > v.y1 + 0.2) continue;
      const col = b.color || COL.rain; let g = groups.get(col); if (!g) groups.set(col, (g = [])); g.push(b);
    }
    // short streaks behind moving bodies: each keeps its last few positions (one sample per drawn frame)
    const sk = this.post.streak ?? 1;
    if (sk > 0.01) this.streaks(phys, groups, toks, sk);
    c.save();
    groups.forEach((g, col) => {
      if (!g.length) return;
      c.fillStyle = col; c.globalAlpha = o.rainAlpha ?? 0.85; c.beginPath();
      for (const b of g) { const r = Math.max(0.8, b.r * ppu * (b.scale ?? 1)), sx = this.X(b.x), sy = this.Y(b.y); c.moveTo(sx + r, sy); c.arc(sx, sy, r, 0, TAU); }
      c.fill();
    });
    c.restore();
    for (const b of toks) this.token(b);
  }
  // Streaks: a fading line through each body's recent positions. Rain streaks are batched by colour in three bands
  // (newest brightest); token streaks are wider and warm. A body that stops, is pinned or has landed loses its
  // streak over a few frames; a camera jump clears them all.
  streaks(phys, groups, toks, sk) {
    const c = this.ctx, ppu = this.view.ppu, N = STREAK_N, gen = this._streakGen || 0;
    const EMPTY = { n: 0 };
    const push = (b) => { const tr = b._tr; return tr && tr.gen === gen ? tr : EMPTY; };   // samples come from sampleStreaks()
    const P2 = [0, 0], pt = (tr, k) => { const j = (tr.i - 1 - k + 2 * N) % N; P2[0] = this.X(tr.xs[2 * j]); P2[1] = this.Y(tr.xs[2 * j + 1]); return P2; };
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
    // rain
    groups.forEach((g, col) => {
      if (!g.length) return;
      const r0 = g[0].r * ppu;
      c.strokeStyle = col; c.lineWidth = Math.max(0.8, r0 * 1.3);
      for (let band = 0; band < 3; band++) {
        c.globalAlpha = sk * [0.42, 0.22, 0.1][band]; c.beginPath();
        for (const b of g) {
          const tr = push(b); const k0 = band * 2, k1 = Math.min(tr.n - 1, k0 + 2);
          if (tr.n < 2 || k1 <= k0) continue;
          let [x, y] = pt(tr, k0); c.moveTo(x, y);
          for (let k = k0 + 1; k <= k1; k++) { [x, y] = pt(tr, k); c.lineTo(x, y); }
        }
        c.stroke();
      }
    });
    // tokens
    for (const b of toks) {
      const tr = push(b); if (tr.n < 2 || (b.alpha ?? 1) < 0.05) continue;
      const R = (b.shape ? b.shape.R : b.R ?? 0.065) * (b.scale ?? 1) * ppu;
      for (let k = 0; k < tr.n - 1; k++) {
        const [x0, y0] = pt(tr, k), [x1, y1] = pt(tr, k + 1), f = 1 - k / (N - 1);
        c.globalAlpha = sk * (b.alpha ?? 1) * 0.3 * f * f; c.strokeStyle = b.color || '#ffd9a8'; c.lineWidth = Math.max(1, R * 1.25 * (0.4 + 0.6 * f));
        c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
      }
    }
    c.restore();
  }
  // streak samples, taken by the stage every 1/60 s of scene time: nk samples since the last call, spread evenly
  // between each body's previous sample and where it is now (so a slow frame doesn't stretch the streaks)
  sampleStreaks(phys, nk = 1) {
    const N = STREAK_N, gen = this._streakGen || 0;
    for (const b of phys.balls) {
      if (!b.alive) continue;
      let tr = b._tr;
      if (!tr || tr.gen !== gen) { tr = b._tr = { gen, xs: new Float32Array(2 * N), n: 0, i: 0, px: b.x, py: b.y }; }
      const still = b.pin || b.landed || b.hide || (b.vx * b.vx + b.vy * b.vy) < 0.02;
      if (still) { tr.n = Math.max(0, tr.n - nk); tr.px = b.x; tr.py = b.y; continue; }
      for (let k = 1; k <= nk; k++) {
        const f = k / nk;
        tr.xs[2 * tr.i] = tr.px + (b.x - tr.px) * f; tr.xs[2 * tr.i + 1] = tr.py + (b.y - tr.py) * f;
        tr.i = (tr.i + 1) % N; if (tr.n < N) tr.n++;
      }
      tr.px = b.x; tr.py = b.y;
    }
  }
  // a lumpy token. b: { x, y, th, shape | vec+R, morph (0 circle → 1 lumpy), scale, alpha, lit, tok (id), showId,
  // idUpright, tag (text beside it when small), color }
  token(b) {
    const a = b.alpha ?? 1; if (a <= 0.003) return;
    const ppu = this.view.ppu, S = b.shape, sc = b.scale ?? 1, R = (S ? S.R : b.R ?? 0.065) * sc, rpx = R * ppu;
    const sx = this.X(b.x), sy = this.Y(b.y), c = this.ctx;
    if (sx < -rpx * 3 || sx > this.W + rpx * 3 || sy < -rpx * 3 || sy > this.H + rpx * 3) return;
    c.save(); c.globalAlpha = clamp(a);
    if (b.lit) this.glow(b.x, b.y, R * 3.2, { alpha: 0.32 * (typeof b.lit === 'number' ? b.lit : 1) });
    if (rpx < 1.6) { c.fillStyle = b.color || '#f6ead8'; c.beginPath(); c.arc(sx, sy, Math.max(1, rpx), 0, TAU); c.fill(); c.restore(); return; }
    // outline: circle → lumpy by morph, rotated by th (world, counter-clockwise)
    const m = b.morph ?? 1, th = b.th || 0, co = Math.cos(th), si = Math.sin(th);
    const xs = S ? S.xs : null, N = S ? S.N : 28;
    const pts = this._pts || (this._pts = new Float32Array(2 * 64));
    for (let i = 0; i < N; i++) {
      const ph = (i / N) * TAU; let px = Math.cos(ph) * (S ? S.R : R / sc), py = Math.sin(ph) * (S ? S.R : R / sc);
      if (xs && m > 0) { px = lerp(px, xs[2 * i], m); py = lerp(py, xs[2 * i + 1], m); }
      px *= sc; py *= sc;
      pts[2 * i] = sx + (px * co - py * si) * ppu; pts[2 * i + 1] = sy - (px * si + py * co) * ppu;
    }
    c.beginPath();
    let mx = (pts[2 * (N - 1)] + pts[0]) / 2, my = (pts[2 * (N - 1) + 1] + pts[1]) / 2; c.moveTo(mx, my);
    for (let i = 0; i < N; i++) { const j = (i + 1) % N, nx = (pts[2 * i] + pts[2 * j]) / 2, ny = (pts[2 * i + 1] + pts[2 * j + 1]) / 2; c.quadraticCurveTo(pts[2 * i], pts[2 * i + 1], nx, ny); }
    c.closePath();
    const lit = b.lit ? 1 : 0;
    if (rpx > 3.5) {
      const gr = c.createRadialGradient(sx - rpx * 0.32, sy - rpx * 0.38, rpx * 0.08, sx, sy, rpx * 1.22);
      if (b.color) { gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.5, b.color); gr.addColorStop(1, mixHex(b.color, '#000000', 0.45)); }
      else { gr.addColorStop(0, lit ? '#fff6e8' : '#efe0c8'); gr.addColorStop(0.45, lit ? '#ead2b0' : '#cdb48f'); gr.addColorStop(0.85, lit ? '#a88a64' : '#86694c'); gr.addColorStop(1, lit ? '#8c6e4e' : '#68513c'); }
      c.fillStyle = gr;
    } else c.fillStyle = b.color || '#f3e4cc';
    c.fill();
    if (rpx > 5) { c.strokeStyle = lit ? 'rgba(255,244,228,0.9)' : 'rgba(255,236,210,0.5)'; c.lineWidth = Math.max(0.8, rpx * 0.045); c.stroke(); }
    // the id, in VT323, printed on the body (turns with it unless idUpright)
    const showId = b.showId ?? this.showIds ?? true, ida = b.idAlpha ?? 1;   // ids only where the scene shows them (s1)
    if (showId && b.tok !== undefined && rpx >= 9 && ida > 0.01) {
      const s = String(b.tok), size = Math.min(rpx * 0.95, (rpx * 1.62) / Math.max(1, measure(s, 'mono', 400)));
      c.translate(sx, sy); if (!b.idUpright) c.rotate(-th);
      c.globalAlpha = clamp(a) * ida * clamp((rpx - 9) / 5);
      c.font = fontStr('mono', 400, size); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#2a1d10';
      c.fillText(s, 0, size * 0.04);
    } else if (b.tag && rpx < 9) {
      c.restore(); c.save();
      this.screenText(String(b.tag), sx + rpx + 3, sy - rpx - 2, { font: 'mono', size: 13, color: COL.sub, alpha: a * 0.9 });
    }
    c.restore();
  }
}
// flap colours by bucket index and pass (computed once)
const bcache = [[], []];
function bucketColor(i, pass, NB, NBK) {
  let s = bcache[pass][i];
  if (!s) { const hot = i >= NBK, a = ((hot ? i - NBK : i) - NB) / NB * 0.85; s = bcache[pass][i] = pass ? flapDotColor(a, hot) : flapColor(a, hot); }
  return s;
}
const fcache = new Map();
function flapColor(a, hot) {
  const k = (hot ? 'h' : 'n') + a.toFixed(3); let s = fcache.get(k);
  if (!s) { const c = AF.tiltRGB(a); if (hot) { c[0] = Math.round(lerp(c[0], 255, 0.42)); c[1] = Math.round(lerp(c[1], 246, 0.42)); c[2] = Math.round(lerp(c[2], 230, 0.42)); } s = `rgb(${c[0]},${c[1]},${c[2]})`; fcache.set(k, s); }
  return s;
}
function flapDotColor(a, hot) {
  const k = 'd' + (hot ? 'h' : 'n') + a.toFixed(3); let s = fcache.get(k);
  if (!s) { const c = AF.tiltRGB(a), w = hot ? 0.5 : 0.16; s = `rgb(${Math.round(lerp(c[0], 255, w))},${Math.round(lerp(c[1], 240, w))},${Math.round(lerp(c[2], 220, w))})`; fcache.set(k, s); }
  return s;
}
function hexRGB(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function mixHex(a, b, t) { const p = hexRGB(a), q = hexRGB(b); return `rgb(${Math.round(lerp(p[0], q[0], t))},${Math.round(lerp(p[1], q[1], t))},${Math.round(lerp(p[2], q[2], t))})`; }
const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
function scramble(s, k, step) { let o = ''; for (let i = 0; i < Math.max(1, s.length); i++) o += GLYPHS[U.hash(k, i, step) % GLYPHS.length]; return o; }
AF.mixHex = mixHex;
AF.Renderer = Renderer;
})();
