// The plinko engine's core: maths helpers, the 2D physics in the board plane (ported from The Fourth Space's Phys and
// extended with lumpy token bodies), boards of flaps with slots, the fields that set the flaps, and the tilt colours.
// No DOM here. Everything hangs off window.AF (classic scripts, no modules). See plinko/API.md.
//
// World units: the main board is 10 wide. y points UP. Angles are radians, counter-clockwise positive (in world).
// A flap with a > 0 has its right end up (balls roll off to the left); it is drawn cyan → blue. a < 0: amber → red.
(() => {
'use strict';
const AF = (window.AF = window.AF || {});

// ================= util =================
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const invLerp = (a, b, x) => (b === a ? 0 : clamp((x - a) / (b - a)));
const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const ease = {
  lin: (t) => t,
  in: (t) => t * t * t,
  out: (t) => 1 - (1 - t) ** 3,
  io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  sine: (t) => 0.5 - 0.5 * Math.cos(Math.PI * t),
  quart: (t) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2),
  expo: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 2 ** (20 * t - 10) / 2 : (2 - 2 ** (-20 * t + 10)) / 2),
  outBack: (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
  smooth,
};
// mulberry32: a small seeded generator, returns () => [0, 1)
function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// hash(...values) → uint32; values may be numbers (integers best) or strings
function hash(...vs) {
  let h = 0x811c9dc5;
  for (const v of vs) {
    if (typeof v === 'string') { for (let i = 0; i < v.length; i++) { h ^= v.charCodeAt(i); h = Math.imul(h, 16777619); } }
    else { const n = Math.floor(Number(v) || 0); h ^= n | 0; h = Math.imul(h, 16777619); h ^= Math.floor(n / 4294967296) | 0; h = Math.imul(h, 16777619); }
    h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return h >>> 0;
}
const hashf = (...vs) => hash(...vs) / 4294967296;
const wrapA = (a) => a - TAU * Math.floor((a + Math.PI) / TAU);
const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
function fmtBig(n) {
  n = Math.max(0, n);
  if (n < 1e3) return String(Math.round(n));
  const u = [[1e12, ' trillion'], [1e9, ' billion'], [1e6, ' million'], [1e3, 'k']];
  for (const [d, s] of u) if (n >= d) { const v = n / d; return (v < 10 ? v.toFixed(1) : Math.round(v).toString()) + s; }
  return String(n);
}
function shuffle(a, r = Math.random) { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }

AF.util = { TAU, clamp, lerp, invLerp, smooth, ease, rng, hash, hashf, wrapA, damp, fmtBig, shuffle };

// ================= tokens =================
// A token's vector: 8 deterministic values in [-1, 1] (two decimals) from its id. Same id → same bumps, always.
function tokVec(id) {
  const r = rng(hash(id, 0x7f4a7c15));
  const v = [];
  for (let k = 0; k < 8; k++) v.push(Math.round((r() * 2 - 1) * 100) / 100);
  return v;
}
// A lumpy outline: r(φ) = R·(1 + morph·Σ a·v_k·bump(φ − φ_k)), N vertices, recentred on its area centroid.
// Bumps (v > 0) push out by up to a; dents (v < 0) only by an (smaller), so the outline stays near-convex.
// Returns { N, xs (Float32Array x0,y0,x1,y1… body frame), R, rmax, rmin, I (inertia per unit mass), A, off,
// vec, phi(k) (body-frame angle of bump k) }.
function tokenShape(vec, o = {}) {
  const R = o.R ?? 0.065, N = o.N ?? 28, ap = o.a ?? 0.22, an = o.an ?? 0.11, sig = o.sig ?? 0.5, off = o.off ?? 0, m = o.morph ?? 1;
  const K = vec.length, xs = new Float32Array(2 * N);
  for (let i = 0; i < N; i++) {
    const ph = (i / N) * TAU;
    let s = 0;
    for (let k = 0; k < K; k++) {
      const d = wrapA(ph - (off + (k / K) * TAU)), v = vec[k];
      s += (v > 0 ? ap : an) * v * Math.exp(-(d * d) / (sig * sig));
    }
    const r = R * (1 + m * s);
    xs[2 * i] = r * Math.cos(ph); xs[2 * i + 1] = r * Math.sin(ph);
  }
  let A = 0, cx = 0, cy = 0, J = 0;
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N, x0 = xs[2 * i], y0 = xs[2 * i + 1], x1 = xs[2 * j], y1 = xs[2 * j + 1], cr = x0 * y1 - x1 * y0;
    A += cr; cx += (x0 + x1) * cr; cy += (y0 + y1) * cr; J += cr * (x0 * x0 + x0 * x1 + x1 * x1 + y0 * y0 + y0 * y1 + y1 * y1);
  }
  A *= 0.5; cx /= 6 * A; cy /= 6 * A; J /= 12;
  const I = J / A - (cx * cx + cy * cy);
  let rmax = 0, rmin = 1e9;
  for (let i = 0; i < N; i++) {
    xs[2 * i] -= cx; xs[2 * i + 1] -= cy;
    const r = Math.hypot(xs[2 * i], xs[2 * i + 1]); if (r > rmax) rmax = r; if (r < rmin) rmin = r;
  }
  return { N, xs, R, rmax, rmin, I, A, off, vec: vec.slice(), cx, cy, phi: (k) => off + (k / K) * TAU };
}
// the bump phase of a token is fixed by its id too, so tokens don't all look aligned
const tokOff = (id) => hashf(id, 0x1234) * TAU;
AF.tokVec = tokVec;
AF.tokenShape = tokenShape;
AF.tokOff = tokOff;

// ================= 2D physics in the board plane =================
// Ported from The Fourth Space. Plain rigid-ball physics: gravity, a little air drag, bounces that lose energy,
// friction along a surface. Each flap hit carries a little randomness (b.sc scales it), and a ball with a target
// (tx, strength sg) leans that randomness its way. Balls that must land in an exact slot are planned ahead: a few
// rows at a time the same physics is run privately with fresh randomness and the run heading for the slot is kept;
// the ball then replays the whole run exactly (b.path), kicking the flaps it touches as it goes.
// New here: lumpy tokens (kind 1): rigid bodies with angle th and spin w whose contacts use the outline's support
// vertex along the contact normal, so impulses have a lever arm (torque), plus surface friction and rolling resistance.
const TILT = 1.15;
// planner attempts for Board.plan: sg = lean strength, leanMax = cap per bounce, budget = stretch runs
const PLAN_TRIES = [{ sg: 1, leanMax: 0.5, budget: 350 }, { sg: 1.6, leanMax: 0.9, budget: 500 }, { sg: 2.4, leanMax: 1.4, budget: 700 }, { sg: 3.4, leanMax: 2.2, budget: 900 }];
// Every collider (peg 0, flap 1, wall 2) has the same fields in the same order, so property access stays monomorphic
// and number writes don't box (measured: 5–46 % less physics time, 42–79 % less allocation, identical results).
function collider(t, x, y) {
  return { t, x, y, a: 0, w: 0, rest: 0, base: 0, hl: 0, h: 0, r: 0, e: 0, hinged: false, K: 0, C: 0, I: 0, glow: 0, on: true,
    co: 1, si: 0, _a: 0, ext: 0, _s: 0, board: null, fi: -1, outer: false, _ka: 0 };
}
class Phys {
  constructor(o = {}) {
    this.balls = []; this.cols = []; this.zones = []; this.landers = []; this.jobs = [];
    this.grid = null; this.cs = o.cs ?? 0.4; this.dirty = true; this._bh = new Int32Array(1024); this._bn = new Int32Array(256);
    this.time = 0; this.seq = 0; this.st = 0; this.steps = 0;
    this.onHit = null; this.onBall = null; this.onLand = null;
    this.bb = true; this.maxBalls = o.maxBalls ?? 1600;
    const seed = o.seed ?? 1;
    this.rand = rng(hash(seed, 11)); this.prand = rng(hash(seed, 23));
    this.planBudget = o.planBudget ?? 2500;   // planner physics steps per frame (deterministic)
    this.killY = -1e9;
    this._scr = new Float32Array(256);
    this.reset();
  }
  reset() {
    this.speed = 4.2; this.G = 26; this.drag = 0.12; this.vdrag = 0; this.qd = 0.32; this.eLow = 0.14; this.mu = 0.06;
    this.scat = 1.6; this.lean = 0.8; this.leanMax = 0.35;
    // tokens
    this.muT = 0.5; this.roll = 0.0001; this.wdrag = 0.25; this.tokBounce = 1;
    // safety: a body that has come to rest on something gets a small push off it
    this.unstick = true; this.unstickT = 0.5; this.tokUnstickT = 1.4;
    this._eLow = this.eLow;
  }
  clear() { this.balls.length = 0; this.cols.length = 0; this.zones.length = 0; this.landers.length = 0; this.jobs.length = 0; this.dirty = true; this.onHit = null; this.onBall = null; this.onLand = null; this.bb = true; this.reset(); }
  peg(x, y, r = 0.13, e = 0.5) { const c = collider(0, x, y); c.r = r; c.e = e; c.ext = r; this.cols.push(c); this.dirty = true; return c; }
  fin(x, y, a = 0, o = {}) {
    const hl = o.hl ?? 0.32, h = o.h ?? 0.03, c = collider(1, x, y);
    c.a = a; c.rest = a; c.base = a; c.hl = hl; c.h = h; c.hinged = !!o.hinged; c.K = o.K ?? 30; c.C = o.C ?? 3; c.I = o.I ?? 0.15; c.e = o.e ?? 0.65;
    c.on = o.on ?? true; c.co = Math.cos(a); c.si = Math.sin(a); c._a = a; c.ext = hl + h;
    this.cols.push(c); this.dirty = true; return c;
  }
  wall(x1, y1, x2, y2, h = 0.03, e = 0.3) {
    const a = Math.atan2(y2 - y1, x2 - x1), hl = Math.hypot(x2 - x1, y2 - y1) / 2, c = collider(2, (x1 + x2) / 2, (y1 + y2) / 2);
    c.a = a; c.hl = hl; c.h = h; c.e = e; c.co = Math.cos(a); c.si = Math.sin(a); c._a = a; c.ext = hl + h;
    this.cols.push(c); this.dirty = true; return c;
  }
  // a flat grid of cells (size cs); each collider is listed in every cell its bounding box touches
  index() {
    const cs = this.cs;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const c of this.cols) { if (!c.on) continue; const r = c.t === 0 ? c.r : c.hl + c.h; c.ext = r; if (c.x - r < x0) x0 = c.x - r; if (c.x + r > x1) x1 = c.x + r; if (c.y - r < y0) y0 = c.y - r; if (c.y + r > y1) y1 = c.y + r; }
    if (x0 > x1) { this.grid = null; this.dirty = false; return; }
    const gx = Math.floor(x0 / cs), gy = Math.floor(y0 / cs), nx = Math.floor(x1 / cs) - gx + 1, ny = Math.floor(y1 / cs) - gy + 1;
    const cells = new Array(nx * ny);
    for (const c of this.cols) {
      if (!c.on) continue;
      const r = c.ext, i0 = Math.floor((c.x - r) / cs) - gx, i1 = Math.floor((c.x + r) / cs) - gx, j0 = Math.floor((c.y - r) / cs) - gy, j1 = Math.floor((c.y + r) / cs) - gy;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * nx + i; (cells[k] || (cells[k] = [])).push(c); }
    }
    this.grid = { cells, gx, gy, nx, ny };
    this.dirty = false;
  }
  // refresh cached cos/sin of colliders whose angle changed (flaps set from outside, e.g. boards that aren't hinged)
  angles() { for (const c of this.cols) if (c.t !== 0 && c.a !== c._a) { c._a = c.a; c.co = Math.cos(c.a); c.si = Math.sin(c.a); } }
  // a plain round ball (rain): { x, y, vx, vy, r, color, … }
  ball(o) {
    if (this.balls.length >= this.maxBalls) return null;
    const b = { kind: 0, x: 0, y: 0, vx: 0, vy: 0, r: 0.045, tx: null, sg: 0, sy: 99, st: 0, alive: true, born: this.time, pin: false, path: null, landed: null, stay: false, ...o };
    b.id = ++this.seq; this.balls.push(b); return b;
  }
  // a lumpy token: { id (token id), x, y, th, R, vec?, … }. Its id sets its vector and so its shape.
  token(o = {}) {
    const { id = 0, ...rest } = o;
    const vec = o.vec || tokVec(id), R = o.R ?? 0.065;
    const shape = o.shape || tokenShape(vec, { R, off: o.off ?? tokOff(id), a: o.a, an: o.an });
    const b = this.ball({ kind: 1, r: R * 1.04, th: 0, w: 0, sc: 0.8, stay: true, morph: 1, alpha: 1, scale: 1, ...rest, tok: id, vec, shape, rmax: shape.rmax, I: shape.I });
    if (!b) return null;
    b._p = new Float32Array(2 * shape.N);
    return b;
  }
  release(b, o = {}) { if (!b) return b; b.pin = false; if (o.vx !== undefined) b.vx = o.vx; if (o.vy !== undefined) b.vy = o.vy; if (o.w !== undefined) b.w = o.w; return b; }
  rnd(b) { return b.rng ? b.rng() : this.rand(); }
  _hit(b, c, vn, rn) {
    if (c.board) c.board._hit(b, c, vn, rn);
    if (this.onHit) this.onHit(b, c, vn, rn);
    if (b.onHit) b.onHit(b, c, vn, rn);
  }
  // a round ball against a round peg or a capsule (flap or wall); returns the spin it gives a hinged flap
  contact(b, c, sg) {
    let qx, qy, m, rx = 0, ry = 0;
    const ex = b.x - c.x, ey = b.y - c.y, er = c.ext + b.r;
    if (ex * ex + ey * ey > er * er) return 0;
    if (c.t === 0) { qx = c.x; qy = c.y; m = b.r + c.r; }
    else {
      const co = c.co, si = c.si, t = clamp(ex * co + ey * si, -c.hl, c.hl);
      qx = c.x + co * t; qy = c.y + si * t; m = b.r + c.h; rx = qx - c.x; ry = qy - c.y;
    }
    const dx = b.x - qx, dy = b.y - qy, d2 = dx * dx + dy * dy;
    if (d2 >= m * m || d2 < 1e-12) return 0;
    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
    b.x = qx + nx * m; b.y = qy + ny * m;
    const w = c.t === 1 ? c.w || 0 : 0, ux = b.vx + w * ry, uy = b.vy - w * rx;
    const vn = ux * nx + uy * ny;
    if (vn >= 0) return 0;
    const I = c.t === 1 && c.hinged ? c.I : 0, rn = rx * ny - ry * nx;
    const e = -vn < this._eLow ? 0 : c.e;                      // a slow touch just rests instead of buzzing
    const j = -(1 + e) * vn / (1 + (I ? rn * rn / I : 0));
    b.vx += j * nx; b.vy += j * ny;
    // friction along the surface: a ball on a sloped flap rolls off its low end
    const tx = -ny, ty = nx, vt = ux * tx + uy * ty, jt = clamp(-vt * 0.5, -this.mu * j, this.mu * j);
    b.vx += jt * tx; b.vy += jt * ty;
    // real impacts only (never while resting): no two bounces alike, and a ball with a target leans its bounce that way
    if (c.t !== 2 && e) {
      const ln = b.tx !== null && sg && b.y < b.sy ? clamp((b.tx - b.x) * sg * 0.5, -1, 1) : 0;
      const lm = b.leanMax ?? this.leanMax;
      b.vx += (this.rnd(b) - 0.5) * this.scat * (b.sc ?? 1) * -vn + clamp(ln * this.lean * -vn, -lm, lm);
    }
    if (b.hits) b.hits.push(c, -vn, rn);
    else this._hit(b, c, -vn, rn);
    return I ? -j * rn / I : 0;
  }
  // a lumpy token against a peg or capsule. The normal runs from the obstacle's nearest point to the token's centre;
  // the contact point is the outline's support vertex along it (the deepest one), so the impulse has a lever arm.
  contactTok(b, c, sg) {
    let qx, qy, m, rx = 0, ry = 0;
    const ex = b.x - c.x, ey = b.y - c.y, er = c.ext + b.rmax;
    if (ex * ex + ey * ey > er * er) return 0;
    if (c.t === 0) { qx = c.x; qy = c.y; m = c.r; }
    else {
      const co = c.co, si = c.si, t = clamp(ex * co + ey * si, -c.hl, c.hl);
      qx = c.x + co * t; qy = c.y + si * t; m = c.h; rx = qx - c.x; ry = qy - c.y;
    }
    const dx = b.x - qx, dy = b.y - qy, d2 = dx * dx + dy * dy, lim = b.rmax + m;
    if (d2 >= lim * lim || d2 < 1e-12) return 0;
    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, P = b._p, N = b.shape.N;
    let best = -1e9, bi = 0;
    for (let i = 0; i < N; i++) { const s = -(P[2 * i] * nx + P[2 * i + 1] * ny); if (s > best) { best = s; bi = i; } }
    const pen = best + m - d;
    if (pen <= 0) return 0;
    b.x += nx * pen; b.y += ny * pen; b._ct = c;
    const ax = P[2 * bi], ay = P[2 * bi + 1];
    const fw = c.t === 1 ? c.w || 0 : 0;
    let ux = b.vx - b.w * ay + fw * ry, uy = b.vy + b.w * ax - fw * rx;
    const vn = ux * nx + uy * ny;
    if (vn >= 0) return 0;
    const iI = 1 / b.I, an = ax * ny - ay * nx;
    const If = c.t === 1 && c.hinged ? c.I : 0, rn = rx * ny - ry * nx;
    const e = -vn < this._eLow ? 0 : c.e * (b.bounce ?? this.tokBounce);
    const j = -(1 + e) * vn / (1 + an * an * iI + (If ? rn * rn / If : 0));
    b.vx += j * nx; b.vy += j * ny; b.w += an * j * iI;
    // surface friction (Coulomb, on the velocity after the normal impulse): sliding turns into rolling
    const tx = -ny, ty = nx;
    ux = b.vx - b.w * ay + fw * ry; uy = b.vy + b.w * ax - fw * rx;
    const vt = ux * tx + uy * ty, at = ax * ty - ay * tx;
    const jt = clamp(-vt / (1 + at * at * iI), -this.muT * j, this.muT * j);
    b.vx += jt * tx; b.vy += jt * ty; b.w += at * jt * iI;
    // rolling resistance: a little spin lost per unit of normal impulse
    const rr = this.roll * j * iI;
    b.w = b.w > rr ? b.w - rr : b.w < -rr ? b.w + rr : 0;
    if (c.t !== 2 && e) {
      const ln = b.tx !== null && sg && b.y < b.sy ? clamp((b.tx - b.x) * sg * 0.5, -1, 1) : 0;
      const lm = b.leanMax ?? this.leanMax;
      b.vx += (this.rnd(b) - 0.5) * this.scat * (b.sc ?? 0.8) * -vn + clamp(ln * this.lean * -vn, -lm, lm);
    }
    if (b.hits) b.hits.push(c, -vn, rn);
    else this._hit(b, c, -vn, rn);
    return If ? -j * rn / If : 0;
  }
  // fallback steering for a body whose plan failed: below its board's last row it is eased over its slot
  assist(b, dt) {
    const A = b.assist, B = A.board;
    if (b.y > B.fieldBottom + B.DY * 0.6 || b.y < B.slotTop) return;
    const want = clamp((B.binX(A.k) - b.x) * 9, -7, 7);
    b.vx += (want - b.vx) * Math.min(1, 14 * dt);
  }
  zoneMods(b, zs) {
    let drag = this.drag, vdrag = this.vdrag, sg = b.sg;
    for (const z of zs) if (b.x > z.x1 && b.x < z.x2 && b.y > z.y1 && b.y < z.y2) { drag += z.drag || 0; vdrag += z.vdrag || 0; sg += z.sg || 0; if (z.fn) z.fn(b, z, this); }
    return [drag, vdrag, sg];
  }
  // forces, drag and contacts for one body over one substep
  move(b, dt, zs) {
    let drag = this.drag, vdrag = this.vdrag, sg = b.sg;
    if (zs.length) [drag, vdrag, sg] = this.zoneMods(b, zs);
    b.vy -= this.G * (b.gm ?? 1) * dt;
    const q = 1 / (1 + this.qd * Math.hypot(b.vx, b.vy) * dt);   // air drag: a long free fall levels off
    b.vx *= q * (1 - Math.min(1, drag * dt)); b.vy *= q * (1 - Math.min(1, vdrag * dt));
    if (b.assist) this.assist(b, dt);
    b.x += b.vx * dt; b.y += b.vy * dt;
    const tok = b.kind === 1;
    if (tok) {
      b.w /= 1 + this.wdrag * dt; b.th += b.w * dt;
      const S = b.shape, V = S.xs, P = b._p, co = Math.cos(b.th), si = Math.sin(b.th);
      for (let i = 0, n = S.N * 2; i < n; i += 2) { const x = V[i], y = V[i + 1]; P[i] = x * co - y * si; P[i + 1] = x * si + y * co; }
      b._ct = false;
    }
    const G = this.grid;
    if (G) {
      const cs = this.cs, rr = tok ? b.rmax : b.r, s = ++this.st;
      let i0 = Math.floor((b.x - rr) / cs) - G.gx, i1 = Math.floor((b.x + rr) / cs) - G.gx, j0 = Math.floor((b.y - rr) / cs) - G.gy, j1 = Math.floor((b.y + rr) / cs) - G.gy;
      if (i0 < 0) i0 = 0; if (j0 < 0) j0 = 0; if (i1 >= G.nx) i1 = G.nx - 1; if (j1 >= G.ny) j1 = G.ny - 1;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const a = G.cells[j * G.nx + i]; if (!a) continue;
        for (let q = 0; q < a.length; q++) {
          const c = a[q];
          if (c._s === s) continue; c._s = s;
          const dw = tok ? this.contactTok(b, c, sg) : this.contact(b, c, sg);
          if (dw) { if (b.spins) b.spins.push(c, dw); else c.w += dw; }
        }
      }
    }
    if (!this.unstick || this.G <= 0) return;
    if (tok) {
      // stuck = touching something and hardly moved for a while (instant velocities jitter while resting)
      if (b._ct && b.ax !== undefined && Math.abs(b.x - b.ax) < 0.03 && Math.abs(b.y - b.ay) < 0.03) {
        b.st += dt;
        if (b.st > this.tokUnstickT) {
          // roll toward the nearer end of whatever it rests on (random on a peg or a long floor)
          const c = b._ct, along = c.t === 1 ? (b.x - c.x) * c.co + (b.y - c.y) * c.si : 0;
          const sd = along > 0.002 ? c.co >= 0 ? 1 : -1 : along < -0.002 ? c.co >= 0 ? -1 : 1 : this.rnd(b) < 0.5 ? -1 : 1;
          b.vx += sd * 0.9; b.vy += 0.3; b.w -= (sd * 0.9) / b.shape.R; b.st = 0;
        }
      } else { b.st = 0; b.ax = b.x; b.ay = b.y; }
    } else if (b.vx * b.vx + b.vy * b.vy < 0.0025) { b.st += dt; if (b.st > this.unstickT) { b.vx += (this.rnd(b) < 0.5 ? -1 : 1) * 0.35; b.st = 0; } } else b.st = 0;
  }
  // has b just entered a slot (below the dividers' tops)? → [lander, slot]
  landed(b) {
    for (const l of this.landers) {
      if (!l.on || !(b.x > l.x1 && b.x < l.x2 && b.y < l.top - (b.r || 0) && b.y >= l.y - 1)) continue;
      const k = clamp(Math.floor((b.x - l.x1) / l.bw), 0, l.n - 1);
      if (l.open && l.open[k]) continue;
      return [l, k];
    }
    return null;
  }
  step(dt) {
    if (this.dirty) this.index();
    this.time += dt;
    this._eLow = Math.max(this.eLow, 1.6 * this.G * dt);
    for (const c of this.cols) {
      if (c.t === 0 || !c.on) continue;
      if (c.t === 1) {
        if (c.hinged) {
          c.w += (-c.K * (c.a - c.rest) - c.C * c.w) * dt; c.a += c.w * dt;
          if (c.a > TILT) { c.a = TILT; if (c.w > 0) c.w *= -0.3; } else if (c.a < -TILT) { c.a = -TILT; if (c.w < 0) c.w *= -0.3; }
        }
        if (c.glow > 0) c.glow = Math.max(0, c.glow - dt * 1.2);
      }
      if (c.a !== c._a) { c._a = c.a; c.co = Math.cos(c.a); c.si = Math.sin(c.a); }
    }
    const zs = this.zones;
    for (const b of this.balls) {
      if (!b.alive || b.pin) continue;
      if (b.path) this.follow(b, dt); else this.move(b, dt, zs);
    }
    if (this.bb) this.collideBalls();
    for (const b of this.balls) {
      if (!b.alive || b.pin) continue;
      if (!b.landed) {
        const hit = this.landed(b);
        if (hit) { b.landed = { lander: hit[0], k: hit[1], t: this.time }; hit[0].fn && hit[0].fn(b, hit[1]); if (!hit[0].ext) { if (this.onLand) this.onLand(b, hit[0], hit[1]); if (b.onLand) b.onLand(b, hit[0], hit[1]); } }
      }
      if (b.landed && !b.stay && b.y < b.landed.lander.y + b.r + 0.07) b.alive = false;   // rain vanishes on the floor
      if (b.y < this.killY || b.y < -900 || b.y > 900 || b.x < -900 || b.x > 900) b.alive = false;
    }
    let k = 0; for (const b of this.balls) if (b.alive) this.balls[k++] = b; this.balls.length = k;
  }
  // replay a planned run: position (and angle) from the recording; flap kicks and hit callbacks when they happened
  follow(b, dt) {
    const P = b.path; b.pt += dt;
    const S = P.stride, f = b.pt / P.h, n = P.n, i = Math.min(Math.floor(f), n - 2), u = Math.min(1, f - i), a = P.xy;
    const o0 = i * S, o1 = o0 + S;
    b.x = a[o0] + (a[o1] - a[o0]) * u; b.y = a[o0 + 1] + (a[o1 + 1] - a[o0 + 1]) * u;
    b.vx = (a[o1] - a[o0]) / P.h; b.vy = (a[o1 + 1] - a[o0 + 1]) / P.h;
    if (S === 3) { b.th = a[o0 + 2] + (a[o1 + 2] - a[o0 + 2]) * u; b.w = (a[o1 + 2] - a[o0 + 2]) / P.h; }
    while (P.ev < P.evs.length && P.evs[P.ev].i <= f) { const e = P.evs[P.ev++]; if (e.dw && e.c.hinged) e.c.w += e.dw; if (e.vn) this._hit(b, e.c, e.vn, e.rn); }
    if (f >= n - 1) b.path = null;
  }
  _scratch(n) { if (this._scr.length < 2 * n) this._scr = new Float32Array(2 * n); return this._scr; }
  // run the physics privately for one body from state o until it lands or drops below y1; record the path
  seg(o, h, y1, maxN) {
    const b = { ...o, hits: [], spins: [] }, xy = [], evs = [], zs = this.zones, tok = b.kind === 1;
    if (tok) b._p = this._scratch(b.shape.N);
    for (let i = 1; i <= maxN; i++) {
      b.hits.length = 0; b.spins.length = 0;
      this.move(b, h, zs); this.steps++;
      xy.push(b.x, b.y); if (tok) xy.push(b.th);
      for (let k = 0; k < b.hits.length; k += 3) evs.push({ i, c: b.hits[k], vn: b.hits[k + 1], rn: b.hits[k + 2], dw: 0 });
      for (let k = 0; k < b.spins.length; k += 2) evs.push({ i, c: b.spins[k], vn: 0, rn: 0, dw: b.spins[k + 1] });
      const hit = this.landed(b);
      if (hit || b.y < y1) return { b, xy, evs, hit };
    }
    return null;
  }
  // Plan a run that lands where want([lander, slot]) says, a few rows at a time. Each stretch is run several times
  // with fresh randomness and the run ending nearest the line toward the target is kept (the next nearest if a later
  // stretch can't make it). Every stretch is plain physics, so the whole run is too. Yields between stretches.
  *planner(o, tx, want, opt = {}) {
    const self = this, h = opt.h ?? 0.006, cut = opt.cut ?? 1.44, K = opt.k ?? 6, KF = opt.kf ?? 16, yL = opt.yL ?? -5.1, maxN = Math.ceil((opt.maxT ?? 7) / h), slow = opt.slow ?? 0.12;
    let budget = opt.budget ?? 300;
    const x0 = o.x, y0 = o.y, aim = (y) => (y <= yL ? tx : tx + (x0 - tx) * Math.pow(clamp((y - yL) / Math.max(1e-6, y0 - yL), 0, 1), 1.3));
    function* go(s) {
      const fin = s.y - cut < yL + 0.5, cands = [];
      for (let t = 0, n = fin ? KF : K; t < n && budget > 0; t++) {
        budget--;
        if (self.dirty) self.index();
        if (t === 0) self.angles();
        const r = self.seg({ ...s, rng: rng((self.prand() * 4294967296) >>> 0) }, h, fin ? -1e9 : s.y - cut, maxN);
        yield;
        if (!r) continue;
        if (r.hit) { if (want(r.hit)) return [r]; continue; }
        if (!fin) cands.push({ r, d: Math.abs(r.b.x - aim(r.b.y)) + slow * r.xy.length * h / (o.kind === 1 ? 3 : 2) });   // prefer runs that keep moving
      }
      cands.sort((p, q) => p.d - q.d);
      for (const c of cands.slice(0, 4)) { if (budget <= 0) break; const rest = yield* go(c.r.b); if (rest) return [c.r, ...rest]; }
      return null;
    }
    const tok = o.kind === 1, S = tok ? 3 : 2;
    const segs = yield* go({ ...o, st: 0, sg: opt.sg ?? (o.kind === 1 ? 1 : 0.5), leanMax: opt.leanMax ?? (o.kind === 1 ? 0.5 : o.leanMax), sy: 99, tx, hits: null, spins: null, path: null, landed: null, pin: false, assist: null });
    if (!segs) return null;
    const xy = tok ? [o.x, o.y, o.th] : [o.x, o.y], evs = [];
    for (const g of segs) { const base = xy.length / S - 1; for (const e of g.evs) evs.push({ ...e, i: e.i + base }); for (const v of g.xy) xy.push(v); }
    const hit = segs[segs.length - 1].hit;
    const end = segs[segs.length - 1].b;
    return { xy: new Float32Array(xy), n: xy.length / S, stride: S, h, evs, ev: 0, lander: hit[0], k: hit[1], end: { vx: end.vx, vy: end.vy, w: end.w || 0 } };
  }
  plan(o, tx, want, opt) { const g = this.planner(o, tx, want, opt); let r; while (!(r = g.next()).done); return r.value; }
  // plan across frames: cb(path or null) when done. work(steps) is called once per frame by the stage.
  planLater(o, tx, want, opt, cb) { const j = { g: this.planner(o, tx, want, opt), cb, done: false, result: null }; this.jobs.push(j); return j; }
  work(budget = this.planBudget) {
    const s0 = this.steps;
    while (this.jobs.length && this.steps - s0 < budget) {
      const j = this.jobs[0], r = j.g.next();
      if (r.done) { this.jobs.shift(); j.done = true; j.result = r.value; j.cb && j.cb(r.value); }
    }
  }
  // finish one planning job now (blocking)
  finish(j) {
    if (!j || j.done) return;
    let r; while (!(r = j.g.next()).done);
    const i = this.jobs.indexOf(j); if (i >= 0) this.jobs.splice(i, 1);
    j.done = true; j.result = r.value; j.cb && j.cb(r.value);
  }
  collideBalls() {
    const B = this.balls, n = B.length; if (n < 2) return;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, rm = 0;
    for (let i = 0; i < n; i++) { const b = B[i]; if (!b.alive || b.pin) continue; if (b.x < x0) x0 = b.x; if (b.x > x1) x1 = b.x; if (b.y < y0) y0 = b.y; if (b.y > y1) y1 = b.y; if (b.r > rm) rm = b.r; }
    if (x0 > x1) return;
    let cs = Math.max(0.1, 2 * rm), nx = Math.floor((x1 - x0) / cs) + 1, ny = Math.floor((y1 - y0) / cs) + 1;
    while (nx * ny > 250000) { cs *= 2; nx = Math.floor((x1 - x0) / cs) + 1; ny = Math.floor((y1 - y0) / cs) + 1; }
    if (this._bh.length < nx * ny) this._bh = new Int32Array(nx * ny * 2);
    if (this._bn.length < n) this._bn = new Int32Array(n * 2);
    const head = this._bh, next = this._bn; head.fill(-1, 0, nx * ny);
    for (let i = 0; i < n; i++) { const b = B[i]; if (!b.alive || b.pin) { next[i] = -1; continue; } const k = Math.floor((b.y - y0) / cs) * nx + Math.floor((b.x - x0) / cs); next[i] = head[k]; head[k] = i; }
    for (let i = 0; i < n; i++) {
      const a = B[i]; if (!a.alive || a.pin || a.ghost) continue;
      const ci = Math.floor((a.x - x0) / cs), cj = Math.floor((a.y - y0) / cs);
      for (let jj = cj - 1; jj <= cj + 1; jj++) {
        if (jj < 0 || jj >= ny) continue;
        for (let ii = ci - 1; ii <= ci + 1; ii++) {
          if (ii < 0 || ii >= nx) continue;
          for (let j = head[jj * nx + ii]; j >= 0; j = next[j]) {
            if (j <= i) continue;
            const b = B[j]; if (b.ghost || (a.path && b.path)) continue;
            const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r, d2 = dx * dx + dy * dy;
            if (d2 >= rr * rr || d2 < 1e-12) continue;
            const d = Math.sqrt(d2), nx_ = dx / d, ny_ = dy / d, o = rr - d;
            // a planned body is on rails: it shoulders others aside and is never knocked off its run
            const wa = a.path ? 0 : b.path ? 1 : 0.5, wb = 1 - wa;
            a.x -= nx_ * o * wa; a.y -= ny_ * o * wa; b.x += nx_ * o * wb; b.y += ny_ * o * wb;
            const vn = (b.vx - a.vx) * nx_ + (b.vy - a.vy) * ny_;
            if (vn < 0) { const q = -1.56 * vn; a.vx -= q * wa * nx_; a.vy -= q * wa * ny_; b.vx += q * wb * nx_; b.vy += q * wb * ny_; if (this.onBall) this.onBall(a, b, -vn); }
          }
        }
      }
    }
  }
  run(dt, sub = 8) {
    if (dt <= 0) return;
    sub = Math.ceil(Math.max(sub, Math.ceil(2.4 * this.speed)) * clamp(dt * 60, 1, 2));
    const h = (dt * this.speed) / sub;
    for (let i = 0; i < sub; i++) this.step(h);
  }
  count(kind) { let n = 0; for (const b of this.balls) if (b.alive && (kind === undefined || b.kind === kind)) n++; return n; }
}
AF.Phys = Phys;
AF.TILT = TILT;
AF.PLAN_TRIES = PLAN_TRIES;

// ================= fields: functions (u, v) → flap angle =================
// u, v are board-local and unscaled: u runs -5..5 across a board, v is up from the board's centre (about -7..7).
const FIELD = {
  level: () => 0,
  // tiny random tilts, like an untrained board
  untrained: (seed = 1, amp = 0.08) => (u, v) => (hashf(Math.round(u * 97), Math.round(v * 97), seed) - 0.5) * 2 * amp,
  // smooth gaussian-noise-like field (sum of random plane waves): cohesive locally, varied across the board
  noise(seed = 7, o = {}) {
    const r = rng(hash(seed, 0xf1e1d)), n = o.waves ?? 14, amp = o.amp ?? 0.75, lmin = o.lmin ?? 2.4, lmax = o.lmax ?? 7, sc = o.scale ?? 1, waves = [];
    let norm = 0;
    for (let i = 0; i < n; i++) {
      const ang = r() * TAU, lam = (lmin + r() * (lmax - lmin)) * sc, wgt = 0.5 + r();
      waves.push([(Math.cos(ang) * TAU) / lam, (Math.sin(ang) * TAU) / lam, r() * TAU, wgt]); norm += wgt * wgt;
    }
    norm = Math.sqrt(norm / 2);
    return (u, v) => { let s = 0; for (const w of waves) s += w[3] * Math.sin(w[0] * u + w[1] * v + w[2]); return clamp(amp * Math.tanh((1.25 * s) / norm), -TILT, TILT); };
  },
  // an organic flow (from The Fourth Space): every flap tilted at least ~0.4
  flow: (u, v) => { const a = 0.8 * Math.sin(0.42 * u + 0.33 * v + 1.1) * Math.cos(0.29 * v - 0.23 * u + 0.4) + 0.32 * Math.sin(0.17 * u - 0.41 * v); return clamp(Math.sign(a || 1) * (0.42 + Math.abs(a) * 0.6), -0.9, 0.9); },
  // everything leans toward the middle
  groove: (u) => clamp(-0.85 * Math.tanh(u / 1.3), -0.9, 0.9),
  // separate channels at board-local x positions cs: every flap leans toward the nearest one, so balls gather into
  // streams (a > 0 rolls left, so a flap right of its channel leans positive)
  chan: (cs) => (u, v) => { let c = cs[0]; for (const q of cs) if (Math.abs(u - q) < Math.abs(u - c)) c = q; return clamp(0.72 * Math.tanh((u - c) / 0.32) * (1 + 0.12 * Math.sin(0.9 * v + 1.7 * u)), -0.85, 0.85); },
  blend: (f, g, k) => (u, v, it) => lerp(f(u, v, it), g(u, v, it), typeof k === 'function' ? k(u, v, it) : k),
  add: (f, g) => (u, v, it) => f(u, v, it) + g(u, v, it),
  scale: (f, s) => (u, v, it) => f(u, v, it) * s,
};
FIELD.trained = FIELD.noise(2023);
AF.FIELD = FIELD;

// ================= tilt colours =================
// level: dim warm grey; a > 0: cyan → blue; a < 0: amber → red; colour and strength grow with |a| (full by ~0.85)
const C_LEVEL = [111, 102, 90], C_CY = [127, 216, 255], C_BL = [74, 109, 255], C_AM = [255, 179, 71], C_RD = [255, 90, 61];
function tiltRGB(a, out = [0, 0, 0]) {
  const t = clamp(Math.abs(a) / 0.85), A = a >= 0 ? C_CY : C_AM, B = a >= 0 ? C_BL : C_RD;
  let p, q, k;
  if (t < 0.5) { p = C_LEVEL; q = A; k = smooth(t / 0.5); } else { p = A; q = B; k = (t - 0.5) / 0.5; }
  out[0] = Math.round(lerp(p[0], q[0], k)); out[1] = Math.round(lerp(p[1], q[1], k)); out[2] = Math.round(lerp(p[2], q[2], k));
  return out;
}
function tiltColor(a, alpha = 1) { const c = tiltRGB(a); return alpha >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${alpha.toFixed(3)})`; }
AF.tiltRGB = tiltRGB;
AF.tiltColor = tiltColor;

// ================= boards =================
// A lattice of short hinged flaps over a row of word slots, inside two side walls. Built into a Phys.
// Geometry (scale 1): 10 wide, cols 26 (flap pitch DX = 10/cols), rows 30, slots from the label list.
// (x, y) is the board's centre; see the edge properties set by _edges().
class Board {
  constructor(phys, o = {}) {
    this.phys = phys; this.o = o;
    const s = (this.scale = o.scale ?? 1);
    this.cols = o.cols ?? 26; this.rows = o.rows ?? 30;
    this.W = (o.width ?? 10) * s;
    this.DX = this.W / this.cols; this.DY = this.DX * (o.rowGap ?? 0.92);
    this.hl = this.DX * (o.flapLen ?? 0.24); this.fh = this.DX * 0.05;
    this.tokenR = this.DX * (o.tokenK ?? 0.17); this.rainR = this.DX * (o.rainK ?? 0.11);
    let labels = o.slots ?? (AF.STORY && AF.STORY.SLOTS) ?? 16;
    if (typeof labels === 'number') labels = Array.from({ length: labels }, () => '');
    this.nb = labels.length; this.bw = this.W / this.nb;
    // endless field: o.ext extra world units of flaps (and filler slots) past each side, fading into the dark at the far
    // end. 0 = a plain board. The core slots keep their indices 0..nb-1; the filler slots live in this.extSlots.
    this.ext = (o.ext ?? 0) * s;
    this.extFill = o.extLabels || (AF.STORY && AF.STORY.FILLER) || [];
    this.topPad = (o.topPad ?? 1.8) * this.DY; this.gap = 2.4 * this.DY; this.slotH = (o.slotH ?? 1.9) * s;
    this.fieldH = (this.rows - 1) * this.DY;
    this.H = this.topPad + this.fieldH + this.gap + this.slotH;
    this.x = o.x ?? 0; this.y = o.y ?? 0;
    if (o.top !== undefined) this.y = o.top - this.H / 2;
    if (o.below) this.y = o.below.bottom - (o.gap ?? 1.2) - this.H / 2;
    this._edges();
    this.hinged = o.hinged ?? true; this.tension = o.tension ?? 0.5;
    this.title = o.title || ''; this.alpha = o.alpha ?? 1; this.extAlpha = o.extAlpha ?? 1; this.labelAlpha = o.labels === false ? 0 : 1; this.frameAlpha = o.frame ?? 1;
    this.visible = true; this.learn = null; this.memory = 0; this.nudge = 0; this.nudgeAll = false; this.onLand = null; this.onHit = null;
    this.landings = []; this.counts = new Array(this.nb).fill(0); this.glow = new Float32Array(this.nb); this.el = 0; this._tw = null;
    this.labels = labels.map((t) => ({ t: String(t), n: String(t), f: 1 }));
    this._build();
    this.setTension(this.tension);
    if (o.field) this.setField(o.field, 0, null, { snap: true });
  }
  _edges() {
    this.left = this.x - this.W / 2; this.right = this.x + this.W / 2;
    this.top = this.y + this.H / 2; this.bottom = this.y - this.H / 2;
    this.fieldTop = this.top - this.topPad; this.fieldBottom = this.fieldTop - this.fieldH;
    this.slotTop = this.fieldBottom - this.gap; this.slotBottom = this.bottom;
    this.spawnY = this.fieldTop + this.topPad * 0.55;
  }
  _build() {
    const P = this.phys, s = this.scale, wh = 0.02 * s;
    this.flaps = [];
    for (let i = 0; i < this.rows; i++) {
      // offset rows carry a flap right out to each edge (in place of half-pegs in the walls), so the lattice runs to the
      // board's edge and no ball can drop straight down a side
      const n = i % 2 ? this.cols : this.cols - 1, ly = this.fieldTop - this.y - i * this.DY;
      for (let j = 0; j < n; j++) {
        const lx = (j - (n - 1) / 2) * this.DX;
        const c = P.fin(this.x + lx, this.y + ly, 0, { hinged: this.hinged, hl: this.hl, h: this.fh });
        c.board = this; c.fi = this.flaps.length;
        this.flaps.push({ c, lx, ly, u: lx / s, v: ly / s, row: i, col: j });
      }
    }
    this.nCore = this.flaps.length;
    if (this.ext > 0) this._buildExt();
    const L = this.left, R = this.right, XL = L - this.ext, XR = R + this.ext;
    this.walls = [P.wall(XL, this.bottom, XL, this.top, wh), P.wall(XR, this.bottom, XR, this.top, wh)];
    // the side walls are invisible over the field (drawn only round the slots); no half-pegs any more
    this.pegs = [];
    this.dividers = [];
    for (let k = 1; k < this.nb; k++) { const x = L + k * this.bw; this.dividers.push(P.wall(x, this.bottom, x, this.slotTop, 0.012 * s)); }
    this.floor = [];
    for (let k = 0; k < this.nb; k++) this.floor.push(P.wall(L + k * this.bw, this.bottom, L + (k + 1) * this.bw, this.bottom, wh));
    this.lander = { x1: L, x2: R, y: this.bottom, top: this.slotTop, bw: this.bw, n: this.nb, on: true, open: new Uint8Array(this.nb), board: this, fn: (b, k) => this._land(b, k) };
    P.landers.push(this.lander);
    // filler slots past each side (endless field): dividers, floor and a lander each side that only counts and glows
    this.extSlots = []; this.extLanders = [];
    if (this.ext > 0) {
      const n = Math.ceil(this.ext / this.bw), fill = this.extFill;
      for (const side of [-1, 1]) {
        const x1 = side < 0 ? L - n * this.bw : R, ks = [];
        for (let k = 0; k < n; k++) {
          const x = x1 + k * this.bw, gi = side < 0 ? n - 1 - k : k;   // filler words run outward from the board
          ks.push({ t: fill.length ? String(fill[(gi * 2 + (side < 0 ? 1 : 0)) % fill.length]) : '', x, cx: x + this.bw / 2, glow: 0, side, d: gi + 1 });
          this.dividers.push(Object.assign(P.wall(side < 0 ? x : x + this.bw, this.bottom, side < 0 ? x : x + this.bw, this.slotTop, 0.012 * s), { outer: true }));
          this.floor.push(Object.assign(P.wall(x, this.bottom, x + this.bw, this.bottom, wh), { outer: true }));
        }
        this.extSlots.push(...ks);
        const lan = { x1, x2: x1 + n * this.bw, y: this.bottom, top: this.slotTop, bw: this.bw, n, on: true, open: new Uint8Array(n), board: this, ext: true, ks,
          fn: (b, k) => { if (b.kind === 1 || b.big) ks[k].glow = 1.2; } };
        this.extLanders.push(lan); P.landers.push(lan);
      }
    }
    // with an endless field the core slots still need their outer sides: a divider at each edge of the slot row
    this.edges = this.ext > 0 ? [P.wall(L, this.bottom, L, this.slotTop, 0.012 * s), P.wall(R, this.bottom, R, this.slotTop, 0.012 * s)] : [];
    this._cols = [...this.flaps.map((f) => f.c), ...this.walls, ...this.pegs, ...this.dividers, ...this.edges, ...this.floor];
    this.phys.killY = Math.min(this.phys.killY === -1e9 ? Infinity : this.phys.killY, this.bottom - 3);
  }
  // flaps past each side for the endless field: the same lattice carried on outward, after the core flaps in this.flaps
  _buildExt() {
    const P = this.phys, s = this.scale, half = this.W / 2 + this.ext;
    for (let i = 0; i < this.rows; i++) {
      const row = this.flaps.filter((f) => f.row === i && f.col !== undefined && !f.ext);
      if (!row.length) continue;
      const ly = row[0].ly, lo = Math.min(...row.map((f) => f.lx)), hi = Math.max(...row.map((f) => f.lx));
      for (const [start, step] of [[lo - this.DX, -1], [hi + this.DX, 1]]) {
        for (let lx = start; Math.abs(lx) <= half - this.hl * 0.5; lx += step * this.DX) {
          const c = P.fin(this.x + lx, this.y + ly, 0, { hinged: this.hinged, hl: this.hl, h: this.fh });
          c.board = this; c.fi = this.flaps.length; c.outer = true;
          this.flaps.push({ c, lx, ly, u: lx / s, v: ly / s, row: i, col: -1, ext: true, d: Math.abs(lx) - this.W / 2 });
        }
      }
    }
  }
  // ---- geometry helpers ----
  binX(k) { return this.left + (k + 0.5) * this.bw; }
  binOf(x) { return clamp(Math.floor((x - this.left) / this.bw), 0, this.nb - 1); }
  slotOf(word) { return this.labels.findIndex((L) => L.n === word || L.t === word); }
  slotRect(k) { return { x: this.left + k * this.bw, y: this.bottom, w: this.bw, h: this.slotH, cx: this.binX(k), cy: this.bottom + this.slotH / 2 }; }
  contains(x, y, pad = 0) { return x > this.left - pad && x < this.right + pad && y > this.bottom - pad && y < this.top + pad; }
  // ---- flaps ----
  setTension(t) {
    this.tension = t;
    const K = 140 * t * t + 2, C = 1.6 + 5 * t, I = (0.035 + 0.6 * t * t * t) * (this.hl / 0.32);
    for (const f of this.flaps) { f.c.K = K; f.c.C = C; f.c.I = I; }
  }
  setHinged(h) { this.hinged = h; for (const f of this.flaps) { f.c.hinged = h; if (!h) f.c.w = 0; } }
  fieldValues(fn) { return Float32Array.from(this.flaps, (f) => clamp(fn(f.u, f.v, f), -TILT, TILT)); }
  // move rest angles to fn over dur seconds (0 = now). o.snap also sets the current angles (no spring-in).
  setField(fn, dur = 0, ease = null, o = {}) {
    const to = this.fieldValues(fn);
    if (!dur) { this._tw = null; this.flaps.forEach((f, i) => { f.c.rest = f.c.base = to[i]; if (o.snap || !this.hinged) { f.c.a = to[i]; f.c.w = 0; } }); return this; }
    this._tw = { from: Float32Array.from(this.flaps, (f) => f.c.rest), to, t: 0, dur, ease: ease || AF.util.ease.io };
    return this;
  }
  // rest = lerp(fa, fb, k) right now (call every frame from an anim for a custom blend)
  blendField(fa, fb, k) {
    this._tw = null;
    for (const f of this.flaps) f.c.rest = f.c.base = clamp(lerp(fa(f.u, f.v, f), fb(f.u, f.v, f), k), -TILT, TILT);
    return this;
  }
  // learning: every hit moves its flap's rest a step toward fn (+ noise). o.finish (seconds): a slow global drift
  // that grows toward the deadline guarantees the field has fully arrived by then. o.kind: 0 rain only, 1 tokens only.
  train(fn, o = {}) {
    const tgt = this.fieldValues(fn);
    let e0 = 0; this.flaps.forEach((f, i) => { e0 += Math.abs(tgt[i] - f.c.rest); });
    this.learn = { fn, tgt, rate: o.rate ?? 0.06, noise: o.noise ?? 0.015, finish: o.finish ?? 0, drift: o.drift ?? 1, kind: o.kind, el: 0, err0: Math.max(1e-6, e0 / this.flaps.length), done: false };
    return this;
  }
  stopTraining() { this.learn = null; return this; }
  trainProgress() {
    const L = this.learn; if (!L) return 0;
    let e = 0; this.flaps.forEach((f, i) => { e += Math.abs(L.tgt[i] - f.c.rest); });
    return clamp(1 - e / this.flaps.length / L.err0);
  }
  // tighten in place: each flap's current tilt becomes its rest; release(): back to the field last set
  lock() { for (const f of this.flaps) f.c.rest = clamp(f.c.a, -TILT, TILT); return this; }
  release() { for (const f of this.flaps) f.c.rest = f.c.base; return this; }
  _hit(b, c, vn, rn) {
    c.glow = Math.max(c.glow, b.kind === 1 ? 1 : clamp(vn * 0.35, 0.15, 0.8));
    const L = this.learn;
    if (L && !L.done && (L.kind === undefined || L.kind === b.kind)) {
      const f = clamp(vn / 1.5, 0.3, 1);
      c.rest = clamp(c.rest + (L.tgt[c.fi] - c.rest) * L.rate * f + (this.phys.rand() - 0.5) * L.noise, -TILT, TILT);
    }
    if (this.nudge && (b.kind === 1 || this.nudgeAll) && rn) c.rest = clamp(c.rest - Math.sign(rn) * this.nudge, -TILT, TILT);
    if (this.onHit) this.onHit(b, c, vn, rn);
  }
  // ---- slots ----
  _land(b, k) {
    this.counts[k]++; this.landings.push({ b, k, t: this.phys.time });
    if (b.kind === 1 || b.big) this.glow[k] = Math.max(this.glow[k], 1.2);
    if (this.onLand) this.onLand(b, k);
  }
  light(k, v = 1.2) { if (k >= 0 && k < this.nb) this.glow[k] = Math.max(this.glow[k], v); return this; }
  resetCounts() { this.counts.fill(0); this.landings.length = 0; return this; }
  // flip the slot labels to a new vocabulary (split-flap: each label squashes, scrambles, settles; staggered)
  setLabels(list, o = {}) {
    const st = typeof o === 'number' ? o : o.stagger ?? 0.045;
    for (let k = 0; k < this.nb; k++) { const t = String(list[k] ?? ''); const L = this.labels[k]; if (L.n === t && L.f >= 1) continue; L.n = t; L.f = -k * st; }
    return this;
  }
  setLabel(k, t, delay = 0) { const L = this.labels[k]; if (!L || (L.n === t && L.f >= 1)) return this; L.n = String(t); L.f = -delay; return this; }
  // open the slot floor (all slots, or a list of slot indices) so bodies fall through to whatever is below
  openSlots(open = true, which = null) {
    const ks = which ? which : [...Array(this.nb).keys()];
    for (const k of ks) { this.floor[k].on = !open; this.lander.open[k] = open ? 1 : 0; }
    this.phys.dirty = true;
    if (open) for (const b of this.phys.balls) if (b.landed && b.landed.lander === this.lander && ks.includes(b.landed.k)) b.landed = null;
    return this;
  }
  // ---- planned drops ----
  // plan a fall for a body (or a state like it) into slot k. Starts now, in the background (deterministic budget).
  // Returns a job: { ready, path, failed, release(body), finish() }. release() pins the body until the plan is ready,
  // snaps it to the planned start and lets it follow the run. If planning fails (rare) the body falls with a lean
  // toward the slot plus a gentle steer under the last row, so it still lands there.
  plan(src, k, o = {}) {
    const phys = this.phys, L = this.lander, tx = this.binX(k), self = this;
    const st = this.state(src);
    const want = (h) => h[0] === L && h[1] === k;
    // each retry leans harder toward the slot (still plain physics, just a stronger bias per bounce)
    const TRIES = o.tries || PLAN_TRIES;
    const job = { board: this, k, ready: false, failed: false, path: null, body: null, released: false, tries: 0, start: st, pj: null };
    const go = () => {
      const T = TRIES[job.tries++];
      const s0 = job.tries > 1 ? { ...st, vx: st.vx + (phys.prand() - 0.5) * 0.3 } : st;
      const opt = { yL: this.fieldBottom, cut: 4 * this.DY, h: 0.006, sg: o.sg ?? T.sg, leanMax: o.leanMax ?? T.leanMax, budget: o.budget ?? T.budget };
      job.pj = phys.planLater(s0, tx, want, opt, (P) => {
        if (P) { job.path = P; job.ready = true; job.start = s0; if (job.body) job._go(); }
        else if (job.tries < TRIES.length) go();
        else { job.failed = true; job.ready = true; if (job.body) job._go(); }
      });
    };
    job._go = () => {
      const b = job.body; if (!b || !b.alive || job.released) return;
      job.released = true; b.pin = false; b.landed = null;
      if (job.path) { b.x = job.path.xy[0]; b.y = job.path.xy[1]; if (job.path.stride === 3) b.th = job.path.xy[2]; b.vx = job.start.vx; b.vy = job.start.vy; b.path = job.path; b.pt = 0; }
      else Object.assign(b, { tx, sg: 1.5, sy: 99, leanMax: 1, assist: { board: self, k } });
      if (o.onRelease) o.onRelease(b, job);
    };
    job.release = (body) => { job.body = body || job.body; if (job.body) job.body.pin = true; if (job.ready) job._go(); return job; };
    job.finish = () => { let n = 0; while (!job.ready && n++ < 12) phys.finish(job.pj); return job; };
    go();
    return job;
  }
  // a full physics state from a body or a plain description: tokens { kind: 1, tok (or id), x, y, th?, R? } or
  // balls { x, y, r? } (velocities default to 0). Bodies are copied as they are.
  state(src) {
    const body = src.alive !== undefined;
    const st = { tx: null, sg: 0, sy: 99, st: 0, ...src, vx: src.vx || 0, vy: src.vy || 0, w: src.w || 0, th: src.th || 0, path: null, landed: null, pin: false, alive: true, assist: null };
    const tok = st.kind === 1 || (!body && (st.shape || st.tok !== undefined || st.id !== undefined));
    if (tok) {
      st.kind = 1; st.tok = st.tok ?? (body ? 0 : st.id ?? 0);
      if (!st.shape) st.shape = tokenShape(st.vec || tokVec(st.tok), { R: st.R ?? this.tokenR, off: tokOff(st.tok) });
      st.rmax = st.shape.rmax; st.I = st.shape.I; st.r = st.r ?? st.shape.R * 1.04; st.sc = st.sc ?? 0.8;
    } else { st.kind = 0; st.r = st.r ?? this.rainR; }
    return st;
  }
  // plan + release in one go. k null/undefined: just let it fall (no plan).
  drop(body, k, o = {}) {
    if (k === null || k === undefined) { this.phys.release(body, o); return null; }
    return this.plan(body, k, o).release(body);
  }
  // ---- placement ----
  setOffset(x, y) {
    const dx = x - this.x, dy = y - this.y; this.x = x; this.y = y; this._edges();
    for (const c of this._cols) { c.x += dx; c.y += dy; }
    for (const l of [this.lander, ...this.extLanders]) { l.x1 += dx; l.x2 += dx; l.y += dy; l.top += dy; }
    for (const e of this.extSlots) { e.x += dx; e.cx += dx; }
    this.phys.dirty = true; return this;
  }
  // the endless field's outer flaps and filler slots: on (in the physics) or off; drawing fades with this.extAlpha
  setExt(on) {
    for (const f of this.flaps) if (f.ext) f.c.on = !!on;
    for (const fl of this.floor) if (fl.outer) fl.on = !!on;   // (.ext on a collider is its reach, set by the hash)
    for (const dv of this.dividers) if (dv.outer) dv.on = !!on;
    for (const l of this.extLanders) l.on = !!on;
    this.phys.dirty = true; return this;
  }
  // take the board out of the physics (its colliders off, its slots dead)
  remove() { for (const c of this._cols) c.on = false; this.lander.on = false; for (const l of this.extLanders) l.on = false; this.visible = false; this.phys.dirty = true; return this; }
  update(dt) {
    this.el += dt;
    const F = this.flaps, tw = this._tw;
    if (tw) {
      tw.t += dt; const k = tw.ease(clamp(tw.t / tw.dur));
      for (let i = 0; i < F.length; i++) F[i].c.rest = F[i].c.base = lerp(tw.from[i], tw.to[i], k);
      if (tw.t >= tw.dur) this._tw = null;
    }
    const L = this.learn;
    if (L && L.finish && !L.done) {
      L.el += dt; const left = L.finish - L.el;
      if (left <= 0) { for (let i = 0; i < F.length; i++) F[i].c.rest = F[i].c.base = L.tgt[i]; L.done = true; }
      else {
        const w = (dt / (left + dt)) * Math.pow(clamp(L.el / L.finish), 2) * L.drift;
        for (let i = 0; i < F.length; i++) { const c = F[i].c; c.rest += (L.tgt[i] - c.rest) * w; c.base = c.rest; }
      }
    }
    if (this.memory) { const k = Math.min(1, this.memory * dt); for (const f of F) f.c.rest = clamp(f.c.rest + (f.c.a - f.c.rest) * k, -TILT, TILT); }
    if (!this.hinged) for (const f of F) { f.c.a = f.c.rest; f.c.w = 0; }
    for (const Lb of this.labels) if (Lb.f < 1) { Lb.f += dt * 2.4; if (Lb.f >= 0.5 && Lb.t !== Lb.n) Lb.t = Lb.n; if (Lb.f >= 1) Lb.f = 1; }
    for (let k = 0; k < this.nb; k++) if (this.glow[k] > 0) this.glow[k] = Math.max(0, this.glow[k] - dt * 0.5);
    for (const e of this.extSlots) if (e.glow > 0) e.glow = Math.max(0, e.glow - dt * 0.5);
  }
}
AF.Board = Board;
})();
