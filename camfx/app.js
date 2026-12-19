// Camera FX: live WebGL2 effects on the phone camera.
// Everything runs in this page; the video never leaves the device.
// The person cutout downloads Google's MediaPipe segmentation model the first time it is chosen;
// MediaPipe's usage-statistics upload is switched off below (see quietMediaPipe).

const MP_VER = '1.5.0';
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}`;
const MP_MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite';

const $ = (s) => document.querySelector(s);
const canvas = $('#c'), video = $('#v');
const ui = $('#ui'), knobsEl = $('#knobs'), chipsEl = $('#chips');
const fpsEl = $('#fps'), toastEl = $('#toast'), errEl = $('#err');

// ---------- small helpers ----------
let toastTimer = 0;
function toast(msg, ms = 2400) {
  toastEl.textContent = msg; toastEl.classList.add('on');
  clearTimeout(toastTimer);
  if (ms > 0) toastTimer = setTimeout(() => toastEl.classList.remove('on'), ms);
}
function hideToast() { clearTimeout(toastTimer); toastEl.classList.remove('on'); }
const store = {
  load() { try { return JSON.parse(localStorage.getItem('camfx.v1')) || {}; } catch { return {}; } },
  save(o) { try { localStorage.setItem('camfx.v1', JSON.stringify(o)); } catch { /* private mode */ } },
};

// ---------- WebGL setup ----------
const gl = canvas.getContext('webgl2', {
  antialias: false, alpha: false, depth: false, stencil: false,
  premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance',
});
if (!gl) fatal('This browser has no WebGL2, which the effects need. Try Safari or Chrome.');
const extF = gl && gl.getExtension('EXT_color_buffer_float');
const extHF = gl && gl.getExtension('EXT_color_buffer_half_float');
gl && gl.bindVertexArray(gl.createVertexArray());
gl && gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

function fatal(msg) { errEl.textContent = msg; $('#go').disabled = true; }

const VS = `#version 300 es
out vec2 vUV;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUV = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
in vec2 vUV; out vec4 o;
uniform vec2 uRes; uniform float uTime;
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float motionAt(sampler2D a, sampler2D b, vec2 uv) { return abs(luma(texture(a, uv).rgb) - luma(texture(b, uv).rgb)); }
`;

let vsShader = null;
function compile(type, src) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    console.error(log, '\n', src.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n'));
    throw new Error('shader compile failed');
  }
  return s;
}
function program(fs) {
  vsShader = vsShader || compile(gl.VERTEX_SHADER, VS);
  const p = gl.createProgram();
  gl.attachShader(p, vsShader); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, HEAD + fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const info = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const a = gl.getActiveUniform(p, i);
    info[a.name.replace(/\[0\]$/, '')] = { loc: gl.getUniformLocation(p, a.name), type: a.type };
  }
  return { p, info };
}

let clockT = 0;
function draw(prog, target, uni = {}) {
  gl.useProgram(prog.p);
  let w, h;
  if (target) { gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb); w = target.w; h = target.h; }
  else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); w = canvas.width; h = canvas.height; }
  gl.viewport(0, 0, w, h);
  const all = { uRes: [w, h], uTime: clockT, ...uni };
  let unit = 0;
  for (const k in all) {
    const u = prog.info[k]; if (!u) continue;
    const v = all[k];
    switch (u.type) {
      case gl.SAMPLER_2D: case gl.SAMPLER_2D_ARRAY:
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(u.type === gl.SAMPLER_2D ? gl.TEXTURE_2D : gl.TEXTURE_2D_ARRAY, v && v.tex ? v.tex : v);
        gl.uniform1i(u.loc, unit++); break;
      case gl.FLOAT: gl.uniform1f(u.loc, v); break;
      case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break;
      case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break;
      case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
      case gl.INT: case gl.BOOL: gl.uniform1i(u.loc, v); break;
    }
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

function makeTex(w, h, kind = 'rgba8', mips = false) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  if (kind === 'half') gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}
function target(w, h, kind = 'rgba8', mips = false) {
  const tex = makeTex(w, h, kind, mips);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fb, w, h, ok, kind };
}
function free(t) { if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); } }
function clearT(t) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
function mipmap(t) { gl.bindTexture(gl.TEXTURE_2D, t.tex || t); gl.generateMipmap(gl.TEXTURE_2D); }

// Float render targets for the simulations (ripples, pattern growth).
let FLOAT_OK = false;
if (gl && (extF || extHF)) { const t = target(4, 4, 'half'); FLOAT_OK = t.ok; free(t); }

// Size of a buffer with the screen's shape and the given long side.
function dims(long) {
  const W = canvas.width, H = canvas.height;
  return W >= H ? [long, Math.max(8, Math.round(long * H / W))] : [Math.max(8, Math.round(long * W / H)), long];
}

// ---------- shaders ----------
const SRC = {
  cam: `uniform sampler2D uCam; uniform vec4 uX;
void main() { o = vec4(texture(uCam, vUV * uX.xy + uX.zw).rgb, 1.0); }`,

  down: `uniform sampler2D uSrc; uniform float uLod;
void main() { o = vec4(textureLod(uSrc, vUV, uLod).rgb, 1.0); }`,

  // Perforated metal panel: one hole per cell of a staggered grid, hole size from the picture.
  perf: `uniform sampler2D uSrc; uniform float uPitch, uContrast, uDay, uLod;
void main() {
  vec2 p = vUV * uRes;
  vec2 s = vec2(uPitch, uPitch * 1.7320508);
  vec2 a = mod(p, s) - 0.5 * s, b = mod(p - 0.5 * s, s) - 0.5 * s;
  vec2 d = dot(a, a) < dot(b, b) ? a : b;
  vec2 c = p - d;
  vec3 col = textureLod(uSrc, c / uRes, uLod).rgb;
  float L = clamp((luma(col) - 0.5) * uContrast + 0.5, 0.0, 1.0);
  float tone = uDay > 0.5 ? 1.0 - L : L;
  float r = 0.5 * uPitch * 0.97 * sqrt(tone);
  float dist = length(d);
  float hole = 1.0 - smoothstep(r - 0.7, r + 0.7, dist);
  float streak = hash(vec2(floor(p.y * 0.8), floor(p.x / 140.0 + hash(vec2(floor(p.y * 0.8), 3.0)) * 4.0)));
  vec3 panel, inside;
  if (uDay > 0.5) {
    panel = vec3(0.80, 0.81, 0.82) * (0.93 + 0.07 * vUV.y) + (streak - 0.5) * 0.035;
    inside = vec3(0.05, 0.055, 0.06);
  } else {
    panel = vec3(0.085, 0.088, 0.095) + (streak - 0.5) * 0.02;
    inside = vec3(1.0, 0.91, 0.76) * (1.0 - 0.28 * clamp(dist / max(r, 0.5), 0.0, 1.0));
  }
  o = vec4(mix(panel, inside, hole), 1.0);
}`,

  rippleStep: `uniform sampler2D uState, uMotA, uMotB; uniform float uInject, uDamp;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), m = textureSize(uState, 0) - 1;
  vec2 c = texelFetch(uState, p, 0).rg;
  float n = texelFetch(uState, clamp(p + ivec2(0, 1), ivec2(0), m), 0).r
          + texelFetch(uState, clamp(p - ivec2(0, 1), ivec2(0), m), 0).r
          + texelFetch(uState, clamp(p + ivec2(1, 0), ivec2(0), m), 0).r
          + texelFetch(uState, clamp(p - ivec2(1, 0), ivec2(0), m), 0).r;
  float h = (2.0 * c.x - c.y + 0.45 * (n - 4.0 * c.x)) * uDamp;
  h += smoothstep(0.06, 0.3, motionAt(uMotA, uMotB, vUV)) * uInject;
  o = vec4(clamp(h, -3.0, 3.0), c.x, 0.0, 1.0);
}`,
  rippleShow: `uniform sampler2D uState, uSrc; uniform vec2 uT;
void main() {
  float l = texture(uState, vUV - vec2(uT.x, 0.0)).r, r = texture(uState, vUV + vec2(uT.x, 0.0)).r;
  float d = texture(uState, vUV - vec2(0.0, uT.y)).r, u = texture(uState, vUV + vec2(0.0, uT.y)).r;
  vec2 g = vec2(r - l, u - d);
  vec3 col = texture(uSrc, vUV - g * 0.03).rgb;
  float s = dot(g, normalize(vec2(-0.6, 0.8)));
  col = col * (1.0 + s * 1.2) + vec3(0.9, 0.95, 1.0) * smoothstep(0.04, 0.3, s) * 0.45;
  o = vec4(col, 1.0);
}`,

  // state: r = 1 - u (kept small so half floats stay precise), g = v
  rdInit: `void main() {
  float s = step(0.94, hash(floor(gl_FragCoord.xy / 8.0)));
  o = vec4(0.5 * s, 0.25 * s, 0.0, 1.0);
}`,
  rdStep: `uniform sampler2D uState, uSrc, uMotA, uMotB; uniform vec2 uFK; uniform float uImage, uLod, uSeed;
vec2 S(ivec2 p, ivec2 m) { return texelFetch(uState, clamp(p, ivec2(0), m), 0).rg; }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), m = textureSize(uState, 0) - 1;
  vec2 c = S(p, m);
  vec2 lap = -c
    + 0.2 * (S(p + ivec2(1, 0), m) + S(p - ivec2(1, 0), m) + S(p + ivec2(0, 1), m) + S(p - ivec2(0, 1), m))
    + 0.05 * (S(p + ivec2(1, 1), m) + S(p + ivec2(-1, 1), m) + S(p + ivec2(1, -1), m) + S(p + ivec2(-1, -1), m));
  float L = luma(textureLod(uSrc, vUV, uLod).rgb);
  float k = uFK.y + uImage * (L > 0.42 ? (L - 0.42) * 0.018 : (L - 0.42) * 0.004);
  float f = uFK.x;
  float a = c.x, v = c.y, r = (1.0 - a) * v * v;
  a += lap.x + r - f * a;
  v += 0.5 * lap.y + r - (f + k) * v;
  float mo = smoothstep(0.06, 0.25, motionAt(uMotA, uMotB, vUV)) * uSeed;
  float rain = step(0.9997, hash(floor(gl_FragCoord.xy / 6.0) + fract(uTime * vec2(7.13, 3.71)) * 977.0)) * (1.0 - smoothstep(0.3, 0.6, L)) * uSeed;
  mo = max(mo, rain);
  a = mix(a, 0.5, mo); v = mix(v, 0.25, mo);
  o = vec4(clamp(a, 0.0, 1.0), clamp(v, 0.0, 1.0), 0.0, 1.0);
}`,
  rdShow: `uniform sampler2D uState;
void main() {
  float v = texture(uState, vUV).g;
  float w = fwidth(v) * 0.8 + 0.01;
  float ink = smoothstep(0.2 - w, 0.2 + w, v);
  vec3 paper = vec3(0.945, 0.937, 0.912) - 0.02 * vnoise(vUV * uRes * 0.35);
  o = vec4(mix(paper, vec3(0.06, 0.065, 0.075), ink), 1.0);
}`,

  sketch: `uniform sampler2D uSrc; uniform vec2 uTx; uniform float uLines, uShade, uS;
float Lm(vec2 uv, float lod) { return luma(textureLod(uSrc, uv, lod).rgb); }
float hatch(vec2 p, vec2 dir, float sp, float w) {
  float d = dot(p, dir) + (vnoise(p * 0.04) - 0.5) * 4.0;
  float x = abs(fract(d / sp) - 0.5) * sp;
  return 1.0 - smoothstep(w * 0.5, w * 0.5 + 0.9, x);
}
void main() {
  vec2 t = uTx * 1.5;
  float a = Lm(vUV + vec2(-t.x, t.y), 0.7), b = Lm(vUV + vec2(0.0, t.y), 0.7), c = Lm(vUV + t, 0.7);
  float d = Lm(vUV + vec2(-t.x, 0.0), 0.7), f = Lm(vUV + vec2(t.x, 0.0), 0.7);
  float g = Lm(vUV - t, 0.7), h = Lm(vUV + vec2(0.0, -t.y), 0.7), i = Lm(vUV + vec2(t.x, -t.y), 0.7);
  float gx = (c + 2.0 * f + i) - (a + 2.0 * d + g);
  float gy = (a + 2.0 * b + c) - (g + 2.0 * h + i);
  float line = smoothstep(0.1, 0.5, length(vec2(gx, gy)) * uLines);
  float tone = 1.0 - Lm(vUV, 2.5);
  vec2 p = vUV * uRes / uS;
  float sh = hatch(p, vec2(0.7071, 0.7071), 6.0, 1.0) * smoothstep(0.32, 0.52, tone);
  sh = max(sh, hatch(p, vec2(-0.7071, 0.7071), 6.0, 1.0) * smoothstep(0.55, 0.72, tone));
  sh = max(sh, hatch(p, vec2(0.981, 0.196), 4.0, 0.9) * smoothstep(0.74, 0.9, tone));
  sh *= 0.5 + 0.5 * vnoise(p * 0.035 + 7.0);
  float dark = clamp(line * 0.85 * (0.75 + 0.25 * vnoise(p * 0.2)) + sh * 0.62 * uShade, 0.0, 1.0);
  vec3 paper = vec3(0.958, 0.95, 0.928) - 0.035 * vnoise(p * 0.7);
  o = vec4(mix(paper, vec3(0.16, 0.165, 0.18), dark), 1.0);
}`,

  ascii: `uniform sampler2D uSrc, uAtlas; uniform vec2 uCell; uniform float uN, uColor, uLod, uAtlasLod;
void main() {
  vec2 p = vUV * uRes;
  vec2 cell = floor(p / uCell), f = fract(p / uCell);
  vec3 c = textureLod(uSrc, (cell + 0.5) * uCell / uRes, uLod).rgb;
  float L = clamp((pow(luma(c), 0.7) - 0.45) * 1.6 + 0.45, 0.0, 1.0);
  float idx = min(floor(L * uN), uN - 1.0);
  float g = textureLod(uAtlas, vec2((idx + f.x) / uN, 1.0 - f.y), uAtlasLod).r;
  vec3 tint = mix(vec3(0.93, 0.95, 0.93), clamp(c * 1.35 + 0.08, 0.0, 1.0), uColor);
  o = vec4(tint * g, 1.0);
}`,

  slitShow: `uniform sampler2DArray uArr; uniform float uHead, uN, uDelay, uDir;
void main() {
  float d;
  if (uDir < 0.5) d = 1.0 - vUV.y;
  else if (uDir < 1.5) d = vUV.x;
  else d = clamp(length((vUV - 0.5) * vec2(uRes.x / uRes.y, 1.0)) * 1.7, 0.0, 1.0);
  float back = d * uDelay * (uN - 2.0);
  float b0 = floor(back), fr = back - b0;
  float l0 = mod(uHead - b0 + uN, uN), l1 = mod(uHead - b0 - 1.0 + uN, uN);
  vec3 c = mix(texture(uArr, vec3(vUV, l0)).rgb, texture(uArr, vec3(vUV, l1)).rgb, fr);
  o = vec4(c, 1.0);
}`,

  cutout: `uniform sampler2D uSrc, uMask; uniform vec4 uX; uniform float uMode, uSoft, uHas, uS;
void main() {
  vec3 cam = texture(uSrc, vUV).rgb;
  if (uHas < 0.5) { o = vec4(cam * 0.6, 1.0); return; }
  vec2 mu = vUV * uX.xy + uX.zw;
  float raw = texture(uMask, mu).r;
  float m = smoothstep(0.5 - uSoft, 0.5 + uSoft, raw);
  vec3 col;
  if (uMode < 0.5) {
    vec2 p = vUV * uRes / uS, ctr = 0.5 * uRes / uS;
    float pitch = 12.0;
    vec2 cell = floor(p / pitch), f = fract(p / pitch) - 0.5;
    float w = 0.5 + 0.5 * sin(length((cell + 0.5) * pitch - ctr) * 0.045 - uTime * 2.2);
    float r = (0.1 + 0.32 * w) * pitch;
    float dotv = 1.0 - smoothstep(r - 0.6, r + 0.6, length(f * pitch));
    col = mix(mix(vec3(0.035), vec3(0.95), dotv), cam, m);
  } else if (uMode < 1.5) {
    vec3 bg = vec3(0.0);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++)
      bg += textureLod(uSrc, vUV + vec2(float(i), float(j)) * vec2(0.025 * uRes.y / uRes.x, 0.025), 4.0).rgb;
    bg /= 9.0;
    bg = mix(vec3(luma(bg)), bg, 0.55) * 0.72;
    col = mix(bg, cam, m);
  } else {
    float halo = textureLod(uMask, mu, 3.5).r;
    float band = smoothstep(0.1, 0.4, raw) * (1.0 - smoothstep(0.5, 0.85, raw));
    vec3 gc = vec3(0.62, 0.9, 1.0);
    col = vec3(luma(cam)) * 0.16 * m + gc * (band * 1.5 + halo * (1.0 - m) * 1.1);
  }
  o = vec4(col, 1.0);
}`,

  mosaic: `uniform sampler2D uSrc; uniform float uTile, uLevels, uLod, uS;
void main() {
  vec2 p = vUV * uRes;
  vec2 cell = floor(p / uTile), f = fract(p / uTile) * uTile;
  vec3 c = textureLod(uSrc, (cell + 0.5) * uTile / uRes, uLod).rgb;
  float L = luma(c);
  float Lq = floor(pow(L, 0.85) * (uLevels - 1.0) + 0.5) / (uLevels - 1.0);
  c = clamp(Lq + (c - L) * 1.15, 0.0, 1.0);
  c *= 0.94 + 0.1 * hash(cell);
  float g = max(1.0, 1.0 * uS);
  float e = min(min(f.x, f.y), min(uTile - f.x, uTile - f.y));
  float tile = smoothstep(g * 0.5 - 0.5, g * 0.5 + 0.5, e);
  c *= 0.97 + 0.08 * (f.y / uTile);
  o = vec4(mix(vec3(0.42, 0.42, 0.4), c, tile), 1.0);
}`,

  thermal: `uniform sampler2D uSrc, uMotA, uMotB; uniform float uGain, uHeat;
vec3 iron(float t) {
  t = clamp(t, 0.0, 1.0) * 5.0;
  vec3 c0 = vec3(0.0, 0.0, 0.03), c1 = vec3(0.2, 0.02, 0.45), c2 = vec3(0.75, 0.05, 0.42);
  vec3 c3 = vec3(0.98, 0.45, 0.05), c4 = vec3(1.0, 0.85, 0.2), c5 = vec3(1.0, 1.0, 0.92);
  if (t < 1.0) return mix(c0, c1, t);
  if (t < 2.0) return mix(c1, c2, t - 1.0);
  if (t < 3.0) return mix(c2, c3, t - 2.0);
  if (t < 4.0) return mix(c3, c4, t - 3.0);
  return mix(c4, c5, t - 4.0);
}
void main() {
  float L = luma(textureLod(uSrc, vUV, 1.5).rgb);
  float mo = smoothstep(0.03, 0.2, motionAt(uMotA, uMotB, vUV));
  float t = clamp((L - 0.5) * uGain + 0.5, 0.0, 1.0) * 0.85 + mo * uHeat * 0.45;
  o = vec4(iron(t), 1.0);
}`,
};
const P = {};
if (gl) for (const k in SRC) P[k] = program(SRC[k]);

// ---------- camera ----------
const camTex = gl ? makeTex(2, 2) : null;
let stream = null, facing = 'user', mirror = true, camFresh = false, camReady = false;
const hasRVFC = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
if (hasRVFC) {
  const onFrame = () => { camFresh = true; video.requestVideoFrameCallback(onFrame); };
  video.requestVideoFrameCallback(onFrame);
}

function cameraError(e) {
  const n = e && e.name;
  if (n === 'NoCameraAPI' || !window.isSecureContext)
    return 'The camera only works on a secure page. Open the https:// link in Safari or Chrome.';
  if (n === 'NotAllowedError' || n === 'SecurityError')
    return 'Camera access was blocked. Allow the camera for this site (Safari: aA menu → Website Settings → Camera), then reload.';
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'No camera was found on this device.';
  if (n === 'NotReadableError' || n === 'AbortError') return 'The camera is busy in another app. Close it and try again.';
  return `Couldn't start the camera (${n || e}).`;
}

async function openCamera(want) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)
    throw Object.assign(new Error('no camera API'), { name: 'NoCameraAPI' });
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  const s = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: want }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
  });
  stream = s;
  video.srcObject = s;
  await video.play().catch(() => {});
  const set = s.getVideoTracks()[0].getSettings ? s.getVideoTracks()[0].getSettings() : {};
  facing = set.facingMode || want;
  mirror = facing !== 'environment';
  camReady = false;
}

function camXform() {
  const vw = video.videoWidth || 1, vh = video.videoHeight || 1;
  const As = canvas.width / canvas.height, Av = vw / vh;
  let sx = 1, sy = 1;
  if (Av > As) sx = As / Av; else sy = Av / As;
  const m = mirror ? -1 : 1;
  return [sx * m, -sy, 0.5 - 0.5 * sx * m, 0.5 + 0.5 * sy];
}

// ---------- shared buffers ----------
const T = { src: null, key: '' };
const M = { a: null, b: null, primed: false };   // camera brightness now / previous frame, for motion
let pxPerCss = 1;

function ensureShared() {
  const key = canvas.width + 'x' + canvas.height;
  if (T.key === key) return;
  T.key = key;
  free(T.src); free(M.a); free(M.b);
  T.src = target(...dims(960), 'rgba8', true);
  M.a = target(...dims(192)); M.b = target(...dims(192)); M.primed = false;
}
const lodFor = (t) => Math.max(0, Math.log2(T.src.w / t.w));      // mip level that averages src down to t
const lodPx = (px) => Math.max(0, Math.log2(Math.max(1, px * T.src.w / canvas.width)));   // average over px screen pixels

function updateMotion() {
  if (!M.primed) { draw(P.down, M.b, { uSrc: T.src, uLod: lodFor(M.b) }); M.primed = true; }
  else { const t = M.a; M.a = M.b; M.b = t; }
  draw(P.down, M.a, { uSrc: T.src, uLod: lodFor(M.a) });
}

// ---------- ASCII glyph atlas ----------
const RAMP = ' .:-=+*#%@';
let atlas = null;
function buildAtlas() {
  const cw = 32, ch = 52, c2 = document.createElement('canvas');
  c2.width = cw * RAMP.length; c2.height = ch;
  const x = c2.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, c2.width, c2.height);
  x.fillStyle = '#fff'; x.font = '600 40px Menlo, "SF Mono", ui-monospace, monospace';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  [...RAMP].forEach((g, i) => x.fillText(g, i * cw + cw / 2, ch / 2 + 2));
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c2);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return { tex, cw, ch };
}

// ---------- person segmentation (MediaPipe, loaded on first use) ----------
const seg = { state: 'idle', task: null, delegate: '', tex: null, buf: null, has: false, slow: false, n: 0, mp: null, fileset: null };

async function createSegmenter(delegate) {
  return seg.mp.ImageSegmenter.createFromOptions(seg.fileset, {
    baseOptions: { modelAssetPath: MP_MODEL, delegate },
    runningMode: 'VIDEO', outputCategoryMask: false, outputConfidenceMasks: true,
  });
}
// MediaPipe posts anonymous usage statistics to Google once a minute. This page keeps
// everything on the phone, so answer those posts locally instead of sending them.
function quietMediaPipe() {
  if (window.__camfxQuiet) return;
  window.__camfxQuiet = true;
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const u = typeof input === 'string' ? input : (input && input.url) || '';
    if (String(u).startsWith('https://odml.pa.googleapis.com/')) return Promise.resolve(new Response('', { status: 200 }));
    return realFetch(input, init);
  };
}
async function loadSeg() {
  if (seg.state !== 'idle') return;
  seg.state = 'loading';
  toast('Downloading the person model…', 0);
  quietMediaPipe();
  try {
    seg.mp = await import(`${MP_BASE}/vision_bundle.mjs`);
    seg.fileset = await seg.mp.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
    let lastErr;
    for (const d of ['GPU', 'CPU']) {
      try { seg.task = await createSegmenter(d); seg.delegate = d; break; } catch (e) { lastErr = e; }
    }
    if (!seg.task) throw lastErr;
    seg.state = 'ready';
    if (current().id === 'cutout') toast('Person model ready');
    else hideToast();
  } catch (e) {
    seg.state = 'error';
    console.warn('segmentation unavailable', e);
    toast("Couldn't load the person model. Check the connection and reload.", 5000);
  }
}
function runSeg() {
  if (seg.state !== 'ready' || !video.videoWidth) return;
  seg.n++;
  if (seg.slow && seg.n % 2) return;
  const t0 = performance.now();
  try {
    seg.task.segmentForVideo(video, t0, (res) => {
      const masks = res.confidenceMasks;
      if (!masks || !masks.length) return;
      const mk = masks[masks.length - 1];
      const f = mk.getAsFloat32Array(), w = mk.width, h = mk.height;
      if (!seg.buf || seg.buf.length !== w * h) seg.buf = new Uint8ClampedArray(w * h);
      const b = seg.buf;
      for (let i = 0; i < b.length; i++) b[i] = f[i] * 255;
      if (!seg.tex) {
        seg.tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, seg.tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      }
      gl.bindTexture(gl.TEXTURE_2D, seg.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, b);
      gl.generateMipmap(gl.TEXTURE_2D);
      seg.has = true;
    });
  } catch (e) {
    console.warn('segmentation failed', e);
    if (seg.delegate === 'GPU') {                         // try once more on the CPU
      seg.state = 'loading'; seg.task.close && seg.task.close();
      createSegmenter('CPU').then((t) => { seg.task = t; seg.delegate = 'CPU'; seg.state = 'ready'; })
        .catch(() => { seg.state = 'error'; toast('The person model failed on this device.', 5000); });
    } else { seg.state = 'error'; toast('The person model failed on this device.', 5000); }
    return;
  }
  const ms = performance.now() - t0;
  seg.slow = ms > 28;
}

// ---------- effects ----------
// knobs: sliders {id,label,min,max,step,value,unit} or choices {id,label,type:'choice',options,value}
const pct = { unit: '%' };
const FX = [
  {
    id: 'camera', name: 'Camera', knobs: [],
    draw() { draw(P.cam, null, { uCam: camTex, uX: camXform() }); },
  },
  {
    id: 'perforated', name: 'Perforated',
    knobs: [
      { id: 'pitch', label: 'Grid', min: 6, max: 40, step: 1, value: 13 },
      { id: 'contrast', label: 'Contrast', min: 0.5, max: 3, step: 0.05, value: 1.5 },
      { id: 'mode', label: 'Light', type: 'choice', options: ['Backlit', 'Daylight'], value: 0 },
    ],
    draw(v) {
      const pitch = v.pitch * pxPerCss;
      draw(P.perf, null, { uSrc: T.src, uPitch: pitch, uContrast: v.contrast, uDay: v.mode, uLod: lodPx(pitch * 0.6) });
    },
  },
  {
    id: 'ripples', name: 'Ripples', float: true, motion: true, stateful: true,
    knobs: [
      { id: 'strength', label: 'Strength', min: 0, max: 1, step: 0.01, value: 0.6, ...pct },
      { id: 'linger', label: 'Linger', min: 0, max: 1, step: 0.01, value: 0.6, ...pct },
    ],
    s: null, key: '',
    alloc() {
      const key = T.key; if (this.key === key) return; this.key = key;
      if (this.s) this.s.forEach(free);
      this.s = [target(...dims(360), 'half'), target(...dims(360), 'half')];
      this.reset();
    },
    reset() { if (this.s) this.s.forEach(clearT); },
    draw(v) {
      this.alloc();
      for (let i = 0; i < 2; i++) {
        draw(P.rippleStep, this.s[1], { uState: this.s[0], uMotA: M.a, uMotB: M.b, uInject: i ? 0 : v.strength * 0.14, uDamp: 0.95 + 0.047 * v.linger });
        this.s.reverse();
      }
      const t = this.s[0];
      draw(P.rippleShow, null, { uState: t, uSrc: T.src, uT: [1 / t.w, 1 / t.h] });
    },
  },
  {
    id: 'pattern', name: 'Pattern', float: true, motion: true, stateful: true,
    knobs: [
      { id: 'preset', label: 'Type', type: 'choice', options: ['Coral', 'Spots', 'Maze'], value: 0, change: (fx) => fx.reset() },
      { id: 'speed', label: 'Speed', min: 1, max: 24, step: 1, value: 12 },
      { id: 'image', label: 'You', min: 0, max: 1, step: 0.01, value: 0.75, ...pct },
    ],
    FK: [[0.0545, 0.062], [0.0367, 0.0649], [0.029, 0.057]],
    s: null, key: '',
    alloc() {
      const key = T.key; if (this.key === key) return; this.key = key;
      if (this.s) this.s.forEach(free);
      this.s = [target(...dims(560), 'half'), target(...dims(560), 'half')];
      this.reset();
    },
    reset() { if (this.s) this.s.forEach((t) => draw(P.rdInit, t)); },
    draw(v) {
      this.alloc();
      const n = Math.round(v.speed), lod = lodFor(this.s[0]);
      for (let i = 0; i < n; i++) {
        draw(P.rdStep, this.s[1], { uState: this.s[0], uSrc: T.src, uMotA: M.a, uMotB: M.b, uFK: this.FK[v.preset], uImage: v.image, uLod: lod, uSeed: i ? 0 : 0.5 });
        this.s.reverse();
      }
      draw(P.rdShow, null, { uState: this.s[0] });
    },
  },
  {
    id: 'sketch', name: 'Sketch',
    knobs: [
      { id: 'lines', label: 'Lines', min: 0.3, max: 3, step: 0.05, value: 1.3 },
      { id: 'shade', label: 'Shading', min: 0, max: 1, step: 0.01, value: 0.75, ...pct },
    ],
    draw(v) { draw(P.sketch, null, { uSrc: T.src, uTx: [1 / T.src.w, 1 / T.src.h], uLines: v.lines, uShade: v.shade, uS: pxPerCss }); },
  },
  {
    id: 'ascii', name: 'ASCII',
    knobs: [
      { id: 'size', label: 'Size', min: 5, max: 22, step: 1, value: 9 },
      { id: 'color', label: 'Colour', min: 0, max: 1, step: 0.01, value: 0, ...pct },
    ],
    draw(v) {
      atlas = atlas || buildAtlas();
      const cw = v.size * pxPerCss, ch = cw * 1.62;
      draw(P.ascii, null, {
        uSrc: T.src, uAtlas: atlas.tex, uCell: [cw, ch], uN: RAMP.length, uColor: v.color,
        uLod: lodPx(cw * 0.8), uAtlasLod: Math.max(0, Math.log2(atlas.cw / cw)),
      });
    },
  },
  {
    id: 'slit', name: 'Time slice', stateful: true,
    knobs: [
      { id: 'dir', label: 'Direction', type: 'choice', options: ['Down', 'Across', 'Rings'], value: 0 },
      { id: 'delay', label: 'Delay', min: 0.05, max: 1, step: 0.01, value: 0.85, ...pct },
    ],
    N: 60, arr: null, fb: null, head: 0, key: '', w: 0, h: 0, filled: false,
    alloc() {
      const key = T.key; if (this.key === key) return; this.key = key;
      if (this.arr) gl.deleteTexture(this.arr);
      [this.w, this.h] = dims(480);
      this.arr = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.arr);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, this.w, this.h, this.N);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.fb = this.fb || gl.createFramebuffer();
      this.filled = false;
    },
    reset() { this.filled = false; },
    write(layer) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.arr, 0, layer);
      draw(P.down, { fb: this.fb, w: this.w, h: this.h }, { uSrc: T.src, uLod: Math.max(0, Math.log2(T.src.w / this.w)) });
    },
    draw(v, fresh) {
      this.alloc();
      if (!this.filled) { for (let i = 0; i < this.N; i++) this.write(i); this.filled = true; }
      else if (fresh) { this.head = (this.head + 1) % this.N; this.write(this.head); }
      draw(P.slitShow, null, { uArr: this.arr, uHead: this.head, uN: this.N, uDelay: v.delay, uDir: v.dir });
    },
  },
  {
    id: 'cutout', name: 'Cutout',
    knobs: [
      { id: 'mode', label: 'Behind you', type: 'choice', options: ['Dots', 'Blur', 'Glow'], value: 0 },
      { id: 'soft', label: 'Edge', min: 0.02, max: 0.45, step: 0.01, value: 0.14 },
    ],
    enter() {
      loadSeg();
      if (seg.state === 'loading') toast('Downloading the person model…', 0);
    },
    draw(v, fresh) {
      if (fresh) runSeg();
      draw(P.cutout, null, {
        uSrc: T.src, uMask: seg.tex || camTex, uX: camXform(), uMode: v.mode, uSoft: v.soft,
        uHas: seg.has ? 1 : 0, uS: pxPerCss,
      });
    },
  },
  {
    id: 'mosaic', name: 'Tiles',
    knobs: [
      { id: 'tile', label: 'Tile', min: 6, max: 48, step: 1, value: 16 },
      { id: 'levels', label: 'Shades', min: 2, max: 8, step: 1, value: 5 },
    ],
    draw(v) {
      const tile = v.tile * pxPerCss;
      draw(P.mosaic, null, { uSrc: T.src, uTile: tile, uLevels: v.levels, uLod: lodPx(tile * 0.7), uS: pxPerCss });
    },
  },
  {
    id: 'thermal', name: 'Thermal', motion: true,
    knobs: [
      { id: 'gain', label: 'Contrast', min: 0.5, max: 3, step: 0.05, value: 1.4 },
      { id: 'heat', label: 'Motion', min: 0, max: 1, step: 0.01, value: 0.6, ...pct },
    ],
    draw(v) { draw(P.thermal, null, { uSrc: T.src, uMotA: M.a, uMotB: M.b, uGain: v.gain, uHeat: v.heat }); },
  },
];

const saved = store.load();
for (const fx of FX) {
  fx.vals = {};
  for (const k of fx.knobs) fx.vals[k.id] = k.value;
  const sv = saved.vals && saved.vals[fx.id];
  if (sv) for (const k of fx.knobs) if (typeof sv[k.id] === 'number') fx.vals[k.id] = sv[k.id];
}
const params = new URLSearchParams(location.search);
let curIdx = Math.max(0, FX.findIndex((f) => f.id === (params.get('fx') || saved.fx || 'perforated')));
const current = () => FX[curIdx];
function persist() {
  const vals = {}; FX.forEach((f) => { vals[f.id] = f.vals; });
  store.save({ fx: current().id, vals });
}

// ---------- UI ----------
function fmt(k, v) {
  if (k.unit === '%') return Math.round(v * 100) + '%';
  return k.step >= 1 ? String(Math.round(v)) : v.toFixed(k.step >= 0.05 ? 1 : 2);
}
function el(tag, cls) { const e = document.createElement(tag); if (cls) e.className = cls; return e; }

function buildKnobs(fx) {
  knobsEl.textContent = '';
  for (const k of fx.knobs) {
    const row = el('div', 'knob'); const lab = el('span'); lab.textContent = k.label; row.append(lab);
    if (k.type === 'choice') {
      row.classList.add('choice');
      const sg = el('div', 'seg');
      k.options.forEach((name, i) => {
        const b = el('button', fx.vals[k.id] === i ? 'on' : ''); b.textContent = name;
        b.onclick = () => {
          fx.vals[k.id] = i; [...sg.children].forEach((c, j) => c.classList.toggle('on', j === i)); persist();
          if (k.change) k.change(fx);
        };
        sg.append(b);
      });
      row.append(sg);
    } else {
      const r = el('input'); r.type = 'range'; r.min = k.min; r.max = k.max; r.step = k.step; r.value = fx.vals[k.id];
      r.setAttribute('aria-label', k.label);
      const out = el('output'); out.textContent = fmt(k, fx.vals[k.id]);
      r.oninput = () => { fx.vals[k.id] = +r.value; out.textContent = fmt(k, fx.vals[k.id]); persist(); };
      row.append(r, out);
    }
    knobsEl.append(row);
  }
}

FX.forEach((fx, i) => {
  const b = el('button', 'chip'); b.textContent = fx.name; b.dataset.fx = fx.id;
  b.onclick = () => setEffect(i);
  chipsEl.append(b);
});

function setEffect(i) {
  curIdx = i;
  const fx = current();
  [...chipsEl.children].forEach((c, j) => c.classList.toggle('on', j === i));
  const chip = chipsEl.children[i];
  if (chip && chip.scrollIntoView) chip.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  buildKnobs(fx);
  $('#reset').classList.toggle('on', !!fx.stateful);
  hideToast();
  if (fx.float && !FLOAT_OK) toast(`${fx.name} needs float graphics, which this browser lacks.`, 4000);
  fx.enter && fx.enter();
  persist();
}

$('#reset').onclick = () => { const fx = current(); fx.reset && fx.reset(); };
canvas.addEventListener('click', () => ui.classList.toggle('hidden'));

$('#flip').onclick = async () => {
  const want = facing === 'environment' ? 'user' : 'environment';
  try { await openCamera(want); }
  catch (e) {
    toast(cameraError(e), 4000);
    try { await openCamera(facing); } catch { /* leave as is */ }
  }
};

function dataURLtoBlob(url) {
  const [head, b64] = url.split(','); const bin = atob(b64);
  const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type: head.slice(5).split(';')[0] });
}
$('#shot').onclick = () => {
  if (!render(performance.now())) return;
  const url = canvas.toDataURL('image/png');          // read in the same task as the draw
  const f = $('#flash'); f.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on')));
  const d = new Date(), pad = (n) => String(n).padStart(2, '0');
  const name = `camfx-${current().id}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.png`;
  const blob = dataURLtoBlob(url);
  const file = new File([blob], name, { type: 'image/png' });
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file] }).catch(() => {});
  } else {
    const a = el('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
};

// ---------- sizing ----------
let sizeDirty = true;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cw = canvas.clientWidth || innerWidth, ch = canvas.clientHeight || innerHeight;
  let W = Math.round(cw * dpr), H = Math.round(ch * dpr);
  const s = Math.min(1, 2048 / Math.max(W, H));
  W = Math.round(W * s); H = Math.round(H * s);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  pxPerCss = W / cw;
  sizeDirty = false;
}
addEventListener('resize', () => { sizeDirty = true; });

// ---------- main loop ----------
function render(now) {
  clockT = now / 1000;
  if (sizeDirty) resize();
  const fresh = hasRVFC ? camFresh : true;
  camFresh = false;
  if (fresh && video.readyState >= 2 && video.videoWidth) {
    gl.bindTexture(gl.TEXTURE_2D, camTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    camReady = true;
  }
  if (!camReady) return false;
  ensureShared();
  draw(P.cam, T.src, { uCam: camTex, uX: camXform() });
  mipmap(T.src);
  let fx = current();
  if (fx.float && !FLOAT_OK) fx = FX[0];
  if (fx.motion && (fresh || !M.primed)) updateMotion();
  fx.draw(fx.vals, fresh);
  return true;
}

let running = false, frames = 0, fpsT = 0;
function loop(now) {
  requestAnimationFrame(loop);
  if (!running || document.hidden) return;
  if (render(now)) frames++;
  if (now - fpsT > 500) { fpsEl.textContent = fpsT ? `${Math.round(frames * 1000 / (now - fpsT))} fps` : ''; frames = 0; fpsT = now; }
}

document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !running) return;
  const track = stream && stream.getVideoTracks()[0];
  if (!track || track.readyState === 'ended') { try { await openCamera(facing); } catch (e) { toast(cameraError(e), 4000); } }
  else if (video.paused) video.play().catch(() => {});
});

canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); running = false; toast('Graphics were reset. Reload the page.', 0); });

$('#go').onclick = async () => {
  errEl.textContent = '';
  $('#go').disabled = true;
  try {
    await openCamera('user');
    $('#start').remove();
    running = true;
    setEffect(curIdx);
  } catch (e) {
    console.warn(e);
    errEl.textContent = cameraError(e);
    $('#go').disabled = false;
  }
};
if (gl && !window.isSecureContext) fatal(cameraError({ name: 'NoCameraAPI' }));
requestAnimationFrame(loop);

// Hooks for automated checks.
window.camfx = {
  setEffect: (id) => setEffect(FX.findIndex((f) => f.id === id)),
  setVal: (k, v) => {
    const fx = current(), kn = fx.knobs.find((x) => x.id === k);
    fx.vals[k] = v; buildKnobs(fx); if (kn && kn.change) kn.change(fx);
  },
  state: () => ({ fx: current().id, floatOK: FLOAT_OK, seg: seg.state, segDelegate: seg.delegate, segHas: seg.has, video: [video.videoWidth, video.videoHeight], canvas: [canvas.width, canvas.height], mirror }),
  effects: FX.map((f) => f.id),
  fx: FX,
};
