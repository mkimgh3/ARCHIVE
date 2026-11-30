// s5 agentic: the model works as an agent, calling tools mid-thought. From s4's end the lower boards fall away and the
// camera returns to board 1; a new question is written ("what's the weather like today?") and the slots flip to a new
// vocabulary. Tools slide in at the sides, linked to the main board by glowing chutes: on the left RESEARCH (itself a
// small agent with its own WEB SEARCH) above CALCULATOR, and below them a SPREADSHEET; on the right CLOCK above
// WEATHER API. The question's tokens drop; three are caught on the way down by arms and sent out, two at once. One
// goes through RESEARCH and CALCULATOR and its result ("4") flies straight into the answer; one goes through CLOCK and
// WEATHER API and its result ("Snowing") is fed back into the board's lower half and lands in its slot; one is
// tabulated in the SPREADSHEET (rows of numbers ticking in) and its result ("2") is fed back too. The answer is
// written after the question; the words that came from the tools in cyan.
(() => {
'use strict';
const AF = window.AF, U = AF.util, ST = AF.STORY;
AF.ends = AF.ends || {};

// ===== shared helpers for s4 / s5 (the same block is in s5-agentic.js; whichever file loads first defines it) =====
if (!AF.S45) AF.S45 = (() => {
  const { clamp, lerp, ease, TAU } = U;
  const H = {};
  // the story's main board, sentence line and whole-board view (story.js BOARD / LINE / standard view)
  H.mainBoard = (S, o = {}) => H.edgeDividers(S.board(Object.assign({ x: 0, y: 0, slots: ST.SLOTS, field: AF.FIELD.trained }, o, ST.BOARD)));
  H.stdLine = (S, B) => S.line({ x: 0, y: B.top + ST.LINE.dy, size: ST.LINE.size, maxW: ST.LINE.maxW, align: 'left', valign: 'bottom' });
  H.stdView = (B) => ({ x: 0, y: (B.bottom + B.top + 3.4) / 2, w: 11, h: B.H + 4.4 });
  // ---- legibility lens for the sentence line ----
  // When the camera pulls far back, the line is drawn scaled about its anchor (L.x, L.y: bottom line, centre) so its
  // words never get smaller than ~2% of the screen height, and nudged sideways to stay inside the view. Identity
  // whenever the line is already that big on screen (the standard view), so it hands over to plain lines invisibly.
  // The layout stays native (pos(), top, … are native); toDrawn / toNative convert. L.lens.on = false turns it off.
  H.lensPx = (R) => clamp(R.H * 0.02, 14, 22);
  H.lensOf = (L) => {
    const Z = L.lens; if (!Z || !Z.on) return null;
    const S = L.S, R = S.R, cam = S.cam, ppu = R.H / cam.span, vw = R.W / ppu;
    let g = Math.max(1, (Z.minPx || H.lensPx(R)) / (L.size * ppu));
    const m = Math.min(0.6, vw * 0.04);
    g = Math.min(g, Math.max(1, (vw - 2 * m) / L.maxW));
    const half = (L.maxW / 2) * g;
    let ax = L.x;
    if (2 * half <= vw - 2 * m) ax = clamp(L.x, cam.x - vw / 2 + m + half, cam.x + vw / 2 - m - half);
    const k = U.smooth((g - 1) / 0.12);
    Z.g = g; Z.ax = L.x + (ax - L.x) * k; Z.ay = L.y;
    return Z;
  };
  H.lens = (L, o = {}) => {
    if (L.lens) return L;
    L.lens = { on: true, g: 1, ax: L.x, ay: L.y, minPx: o.minPx || 0 };
    const native = Object.getPrototypeOf(L).draw;
    L.draw = function (R) {
      const Z = H.lensOf(this);
      if (!Z || (Z.g < 1.0005 && Math.abs(Z.ax - this.x) < 1e-5)) return native.call(this, R);
      const lx = this.x, ly = this.y, g = Z.g, ax = Z.ax, ay = Z.ay;
      return native.call(this, { text: (s, x, y, op) => R.text(s, ax + (x - lx) * g, ay + (y - ly) * g, Object.assign({}, op, { size: (op.size ?? 0.5) * g })) });
    };
    return L;
  };
  H.toDrawn = (L, p) => { const Z = H.lensOf(L) || { g: 1, ax: L.x, ay: L.y }; return { x: Z.ax + (p.x - L.x) * Z.g, y: Z.ay + (p.y - L.y) * Z.g, g: Z.g }; };
  H.toNative = (L, p) => { const Z = H.lensOf(L) || { g: 1, ax: L.x, ay: L.y }; return { x: L.x + (p.x - Z.ax) / Z.g, y: L.y + (p.y - Z.ay) / Z.g }; };
  // a camera target { x, y, w, h } showing everything from yb (world) up to the top of the line as the lens will draw it
  H.fitView = (S, L, yb, o = {}) => {
    const R = S.R, asp = R.W / R.H, w = o.w ?? 11, hl = L.top - L.y, px = H.lensPx(R), pad = o.pad ?? 0.04;
    let h = L.y + hl - yb, top = L.y + hl;
    for (let i = 0; i < 10; i++) {
      const span = Math.max(h, w / asp), g = Math.max(1, (px * span) / (L.size * R.H));
      top = L.y + hl * g + 0.2; h = (top - yb) * (1 + 2 * pad);
    }
    return { x: o.x ?? 0, y: (top + yb) / 2, w, h };
  };
  // ---- tokens at rest ----
  // the orientation a lumpy token settles in on a flat floor (lowest centre of mass) and that height. Same search as
  // the token kit's rest pose in s1/s3 (360 steps, first minimum), so tokens s3 leaves at rest are already there.
  const RP = new WeakMap();
  H.floorH = (shape, th) => { const co = Math.cos(th), si = Math.sin(th), xs = shape.xs; let lo = 1e9; for (let j = 0; j < shape.N; j++) { const y = xs[2 * j] * si + xs[2 * j + 1] * co; if (y < lo) lo = y; } return -lo; };
  H.restPose = (shape) => {
    let r = RP.get(shape); if (r) return r;
    let best = 1e9, bt = 0;
    for (let i = 0; i < 360; i++) { const th = (i / 360) * TAU, h = H.floorH(shape, th); if (h < best - 1e-9) { best = h; bt = th; } }
    r = { th: bt, h: best }; RP.set(shape, r); return r;
  };
  H.floorY = (B) => B.bottom + 0.02 * B.scale;
  // put a token at rest (pinned) in slot k of B, in its canonical pose
  H.placeRest = (S, tok, B, k) => {
    const P = H.restPose(tok.shape);
    Object.assign(tok, { x: B.binX(k), y: H.floorY(B) + P.h, th: P.th, vx: 0, vy: 0, w: 0, pin: true, path: null, assist: null, landed: { lander: B.lander, k, t: S.phys.time } });
    return tok;
  };
  H.restIn = (S, B, id, k, o = {}) => H.placeRest(S, S.token(Object.assign({ id, x: B.binX(k), y: B.bottom + 1, R: B.tokenR }, o)), B, k);
  H.atRest = (tok, B, k) => { const P = H.restPose(tok.shape); return Math.abs(tok.x - B.binX(k)) < 1e-3 && Math.abs(tok.y - (H.floorY(B) + P.h)) < 1e-3 && Math.abs(U.wrapA(tok.th - P.th)) < 1e-3; };
  // a landed token that has come to rest rolls gently (pinned, eased out from its own slow motion) to the canonical
  // pose in the middle of its slot: tidy, and rebuildable by the next scene
  H.settleTo = (S, tok, B, k, dur = 0.6) => {
    const P = H.restPose(tok.shape), x0 = tok.x, y0 = tok.y, th0 = tok.th, x1 = B.binX(k), fy = H.floorY(B);
    const want = th0 - (x1 - x0) / tok.shape.R, th1 = P.th + TAU * Math.round((want - P.th) / TAU);
    Object.assign(tok, { pin: true, path: null, assist: null, vx: 0, vy: 0, w: 0, settling: true });
    const yr0 = y0 - (fy + H.floorH(tok.shape, th0));
    return S.anim(dur, (q) => { tok.x = lerp(x0, x1, q); tok.th = lerp(th0, th1, q); tok.y = fy + H.floorH(tok.shape, tok.th) + yr0 * (1 - q); }, ease.out, () => { tok.settling = false; tok.settled = true; });
  };
  // a landed token, still moving on the floor of its slot: settle it once it has slowed right down (before the
  // engine's unstick nudge can hop it), or after a while anyway. Call every step; returns true when it started.
  H.settleWhenStill = (S, tok, B) => {
    if (tok.settled || tok.settling || tok.path || tok.pin || !tok.landed || tok.landed.lander !== B.lander) return false;
    tok.sT = (tok.sT || 0) + S.dt;
    const v = Math.hypot(tok.vx, tok.vy);
    tok.still = v < 0.3 && Math.abs(tok.w) < 2 ? (tok.still || 0) + S.dt : 0;
    if (tok.still > 0.06 || tok.sT > 1.6) { H.settleTo(S, tok, B, tok.landed.k); return true; }
    return false;
  };
  // the endless field's outer flaps, filler floors/dividers and filler landers in or out of the physics (as
  // Board.setExt, which also catches the core floors: every collider carries a numeric .ext, its reach). Drawing
  // still follows B.extAlpha.
  H.setExt = (B, on) => {
    on = !!on;
    for (const f of B.flaps) if (f.ext === true) f.c.on = on;
    B.floor.slice(B.nb).forEach((c) => { c.on = on; });
    B.dividers.slice(B.nb - 1).forEach((c) => { c.on = on; });
    for (const l of B.extLanders || []) l.on = on;
    B.phys.dirty = true;
    return B;
  };
  // an endless board draws its outer slot edges at x = left / right but has no collider there (its walls moved out
  // to the far ends), so a token in an edge slot could roll through the line: put the two dividers back (in _cols,
  // so they move and go with the board, and the planner's copy gets them too)
  H.edgeDividers = (B) => {
    if (B._s45div || !(B.ext > 0)) return B;
    const P = B.phys, s = B.scale;
    B._s45div = [P.wall(B.left, B.bottom, B.left, B.slotTop, 0.012 * s), P.wall(B.right, B.bottom, B.right, B.slotTop, 0.012 * s)];
    B._cols.push(...B._s45div); P.dirty = true;
    return B;
  };
  // ---- natural falls: no air-drag speed cap (a drop keeps accelerating), low restitution for tokens (at most a
  // small bounce), and stiff flaps, critically damped, that a hit barely swings and that return without wobble.
  // The planner's private copies take the same parameters (syncRest), so plans and replays obey the same physics.
  H.PHYS_KEYS = ['G', 'drag', 'vdrag', 'qd', 'eLow', 'mu', 'scat', 'lean', 'leanMax', 'muT', 'roll', 'wdrag', 'tokBounce', 'unstick', 'unstickT', 'tokUnstickT'];
  H.natural = (S) => { Object.assign(S.phys, { qd: 0, tokBounce: 0.45, muT: 0.35 }); return S; };
  H.stiff = (B, t = 0.7) => { B.setTension(t); for (const f of B.flaps) f.c.C = 2 * Math.sqrt(f.c.K * f.c.I); return B; };
  // slots that catch a falling token dead: floors and dividers with little restitution (a token lands, at most a small bounce)
  H.softSlots = (B, e = 0.1) => { for (const c of [...B.floor, ...B.dividers, ...(B._s45div || [])]) c.e = e; return B; };
  // a board out of the physics (its colliders and slots switched off) while it only moves on screen, and back in;
  // H.slide moves such a board without re-indexing the physics every frame (its colliders are not in the grid)
  H.offBoard = (B) => { for (const c of B._cols) c.on = false; B.lander.on = false; for (const l of B.extLanders || []) l.on = false; B.phys.dirty = true; B._s45off = true; return B; };
  H.onBoard = (B) => { for (const c of B._cols) c.on = true; B.lander.on = true; B._s45off = false; B.phys.dirty = true; return B; };
  H.slide = (B, x, y) => { const d = B.phys.dirty; B.setOffset(x, y); if (B._s45off) B.phys.dirty = d; return B; };
  H.findTok = (S, id) => S.phys.balls.find((b) => b.alive && b.kind === 1 && b.tok === id) || null;
  H.freeze = (b) => { if (b) Object.assign(b, { pin: true, vx: 0, vy: 0, w: 0, path: null, assist: null }); return b; };
  // word i of a line → a token, starting where the lens draws the word (S.tokenFromWord, lens-aware): it shrinks into
  // a ball on the word's pixels, flies to o.to along an arc and bends into its lumpy shape; the word stays
  H.wordToken = (S, L, i, o = {}) => {
    const p = L.pos(i), w = L.words[i], d = H.toDrawn(L, { x: p.x, y: p.y }), R0 = o.R ?? 0.065, to = o.to, dur = o.dur ?? 0.9;
    const sc0 = Math.max(1, (p.h * d.g * 0.42) / R0);
    const tok = S.token({ id: o.id ?? w.id, R: R0, x: d.x, y: d.y, th: o.th ?? 0, pin: true, morph: 0, alpha: 0, scale: sc0, idAlpha: 0 });
    if (!tok) return null;
    S.anim(dur, (k) => {
      const e = ease.io(k);
      tok.x = lerp(d.x, to.x, e); tok.y = lerp(d.y, to.y, e) + Math.sin(e * Math.PI) * (o.arc ?? 0.4);
      tok.alpha = clamp(k * 4); tok.scale = lerp(sc0, 1, ease.io(clamp(k * 1.3))); tok.morph = U.smooth((k - 0.35) / 0.65); tok.idAlpha = U.smooth((k - 0.6) / 0.4);
    }, ease.lin, () => { Object.assign(tok, { x: to.x, y: to.y, scale: 1, morph: 1, idAlpha: 1 }); if (o.done) o.done(tok); });
    return tok;
  };
  // distance along a motion over D seconds that starts at speed v0 and ends at speed v1 (cubic Hermite): hand-offs
  // between a carried token and its physics run keep their speed, so nothing stops or lurches
  H.hermite = (len, D, v0, v1) => {
    const a = Math.min(v0 * D, 2.8 * len), b = Math.min(v1 * D, 2.8 * len);
    return (q) => { q = clamp(q); const q2 = q * q, q3 = q2 * q; return (q3 - 2 * q2 + q) * a + (-2 * q3 + 3 * q2) * len + (q3 - q2) * b; };
  };

  // ---- planned falls on hinged flaps ----
  // The engine's planner runs a token against flaps that stand still, and on this board a lumpy token can wedge between
  // two flap ends there. This is the token kit's method (s1/s3): the token runs alone on a private copy of the board
  // whose flaps swing on their springs when hit, a few rows at a time with fresh randomness, keeping runs that head for
  // the slot; it then replays its run exactly and the real flaps get the same kicks. One addition: a run that touches a
  // board's side walls (invisible over the field) is thrown away, so no ball ever bounces off nothing. Each plan starts
  // from flaps at rest, so it does not depend on the frame rate. H.plan(S, B, src, k, { onRelease }) → job
  // { ready, failed, path, tries, release(body) }; scenes call H.work(S) every step.
  const TRIES = [{ sg: 0.6, leanMax: 0.35, budget: 300 }, { sg: 1.0, leanMax: 0.6, budget: 450 }, { sg: 1.6, leanMax: 1.0, budget: 600 }, { sg: 2.4, leanMax: 1.6, budget: 800 }];
  const NOZ = [];
  H.world = (S, B) => {
    const M = S._s45w || (S._s45w = new Map());
    let W = M.get(B);
    if (W) {   // a board that has moved since: move its copy with it (no rebuild)
      if (W.x !== B.x || W.y !== B.y) { W.C.setOffset(B.x, B.y); W.x = B.x; W.y = B.y; W.P.index(); }
      return W;
    }
    const ix = S.boards.indexOf(B), P = new AF.Phys({ seed: U.hash(S.seed, 's45plan', ix) });
    const o = Object.assign({}, B.o, { x: B.x, y: B.y, field: null }); delete o.below; delete o.top;
    const C = new AF.Board(P, o);
    if (B._s45div) H.edgeDividers(C);
    const map = new Map(); C._cols.forEach((c, i) => map.set(c, B._cols[i]));
    P.index();
    W = { P, C, map, side: new Set(C.walls), act: [], steps: 0, x: B.x, y: B.y, prand: U.rng(U.hash(S.seed, 's45prand', ix)), rs: new Int32Array(1) };
    // the one body every run of this world uses (a fixed shape, reused: no allocation per step), its seeded random
    // stream (mulberry32, as U.rng, but reseeded in place) and scratch for recording a run
    const RS = W.rs;   // the state in an Int32Array: no boxed number per draw
    W.rng = () => { const a = (RS[0] = (RS[0] + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    // (its contact lists are typed stores the engine pushes into: no boxed numbers; "not yet" for the unstick anchor
    // is NaN, which the engine treats as it does undefined, so every field stays a number)
    W.b = { kind: 1, x: 0, y: 0, vx: 0, vy: 0, th: 0, w: 0, r: 0, rmax: 0, I: 0, shape: null, _p: null, sc: 0.8, sg: 0, tx: 0, sy: 99, leanMax: 0, st: 0, ax: NaN, ay: NaN, _ct: null, gm: 1, assist: null, bounce: undefined, hits: store(), spins: store(), rng: W.rng };
    W.rec = new Float32Array(3 * 2048); W.eI = new Int32Array(256); W.eV = new Float64Array(256); W.eR = new Float64Array(256); W.eD = new Float64Array(256); W.eC = []; W.ne = 0;
    M.set(B, W);
    return W;
  };
  const setA = (c, a) => { c.a = a; c._a = a; c.co = Math.cos(a); c.si = Math.sin(a); };
  // a list of (collider, number, number) the engine pushes into, kept in typed arrays
  function store() {
    return { n: 0, c: new Array(64), a: new Float64Array(64), b: new Float64Array(64),
      push(c, a, b) { const i = this.n++; if (i >= this.a.length) { const A = new Float64Array(2 * i), Bb = new Float64Array(2 * i); A.set(this.a); Bb.set(this.b); this.a = A; this.b = Bb; } this.c[i] = c; this.a[i] = a; this.b[i] = b === undefined ? 0 : b; } };
  }
  const syncRest = (W, B) => {
    for (const k of H.PHYS_KEYS) W.P[k] = B.phys[k];
    for (const c of W.act) c._ka = 0; W.act.length = 0;
    B.flaps.forEach((f, i) => { const c = W.C.flaps[i].c; Object.assign(c, { rest: f.c.rest, base: f.c.rest, w: 0, hinged: f.c.hinged, K: f.c.K, C: f.c.C, I: f.c.I }); setA(c, f.c.rest); });
    // the endless field's outer flaps and filler slots as they are now (B.setExt may have taken them out)
    let ch = false;
    B._cols.forEach((c, i) => { const d = W.C._cols[i]; d.e = c.e; if (d.on !== c.on) { d.on = c.on; ch = true; } });
    (B.extLanders || []).forEach((l, i) => { W.C.extLanders[i].on = l.on; });
    if (ch) W.P.index();
  };
  const snapW = (W) => { const s = []; for (const c of W.act) s.push(c, c.a, c.w); return s; };
  const restoreW = (W, s) => {
    for (const c of W.act) { setA(c, c.rest); c.w = 0; c._ka = 0; }
    W.act.length = 0;
    for (let i = 0; i < s.length; i += 3) { const c = s[i]; setA(c, s[i + 1]); c.w = s[i + 2]; c._ka = 1; W.act.push(c); }
  };
  // a body's moving state (what a stretch hands to the next one), copied in and out of the world's one body
  const DYN = ['x', 'y', 'vx', 'vy', 'th', 'w', 'st', 'ax', 'ay', '_ct'];
  const takeState = (b) => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, th: b.th, w: b.w, st: b.st, ax: b.ax, ay: b.ay, _ct: b._ct });
  const putState = (b, s) => { for (const k of DYN) b[k] = s[k]; };
  function stepW(W, b, h) {
    const A = W.act, TILT = AF.TILT; let n = 0;
    for (let i = 0; i < A.length; i++) {
      const c = A[i];
      c.w += (-c.K * (c.a - c.rest) - c.C * c.w) * h; let a = c.a + c.w * h;
      if (a > TILT) { a = TILT; if (c.w > 0) c.w *= -0.3; } else if (a < -TILT) { a = -TILT; if (c.w < 0) c.w *= -0.3; }
      // a flap all but back at rest stops being integrated (a stiff, damped flap creeps in for a long time)
      if (Math.abs(c.w) < 1e-3 && Math.abs(a - c.rest) < 5e-4) { setA(c, c.rest); c.w = 0; c._ka = 0; } else { setA(c, a); A[n++] = c; }
    }
    A.length = n;
    W.P._eLow = Math.max(W.P.eLow, 1.6 * W.P.G * h);
    const Hs = b.hits, Sp = b.spins; Hs.n = 0; Sp.n = 0;
    W.P.move(b, h, NOZ);
    for (let i = 0; i < Sp.n; i++) { const c = Sp.c[i]; if (c.hinged) { c.w += Sp.a[i]; if (!c._ka) { c._ka = 1; A.push(c); } } }
    W.steps++;
  }
  const grow = (a, n) => { if (a.length >= n) return a; const b = new a.constructor(Math.max(n, a.length * 2)); b.set(a); return b; };
  // one run from the world body's current state until it lands or drops below y1: its path and events go into the
  // world's scratch; the result keeps a copy (only runs that are kept cost an allocation)
  function runW(W, b, y1, maxN, h) {
    let n = 0; W.ne = 0; W.eC.length = 0;
    for (let i = 1; i <= maxN; i++) {
      stepW(W, b, h);
      const Hs = b.hits, Sp = b.spins;
      for (let j = 0; j < Hs.n; j++) if (W.side.has(Hs.c[j]) && b.y > W.C.slotTop) return null;   // an invisible side
      if (3 * n + 3 > W.rec.length) W.rec = grow(W.rec, 3 * n + 3);
      W.rec[3 * n] = b.x; W.rec[3 * n + 1] = b.y; W.rec[3 * n + 2] = b.th; n++;
      const ne = W.ne + Hs.n + Sp.n;
      if (ne > W.eI.length) { W.eI = grow(W.eI, ne); W.eV = grow(W.eV, ne); W.eR = grow(W.eR, ne); W.eD = grow(W.eD, ne); }
      for (let j = 0; j < Hs.n; j++) { const e = W.ne++; W.eI[e] = i; W.eC[e] = Hs.c[j]; W.eV[e] = Hs.a[j]; W.eR[e] = Hs.b[j]; W.eD[e] = 0; }
      for (let j = 0; j < Sp.n; j++) { const e = W.ne++; W.eI[e] = i; W.eC[e] = Sp.c[j]; W.eV[e] = 0; W.eR[e] = 0; W.eD[e] = Sp.a[j]; }
      const hit = W.P.landed(b), done = hit || b.y < y1;
      if (done) {
        const ne2 = W.ne;
        return { end: takeState(b), hit: hit || null, n, xy: W.rec.slice(0, 3 * n), eI: W.eI.slice(0, ne2), eV: W.eV.slice(0, ne2), eR: W.eR.slice(0, ne2), eD: W.eD.slice(0, ne2), eC: W.eC.slice(0, ne2) };
      }
      if (b.y < W.P.killY) return null;
    }
    return null;
  }
  function* planGen(W, st, k, o) {
    const C = W.C, h = 0.006, cut = o.cut ?? 4 * C.DY, KC = o.k ?? 6, KF = o.kf ?? 14, yL = C.fieldBottom, maxN = Math.ceil((o.maxT ?? 7) / h), slow = o.slow ?? 0.12, tx = C.binX(k);
    let budget = o.budget;
    const x0 = st.x, y0 = st.y, aim = (y) => (y <= yL ? tx : tx + (x0 - tx) * Math.pow(clamp((y - yL) / Math.max(1e-6, y0 - yL)), 1.3));
    // this plan's constants on the world's body
    const b = W.b;
    Object.assign(b, { kind: 1, r: st.r, rmax: st.rmax, I: st.I, shape: st.shape, sc: st.sc ?? 0.8, sg: o.sg, tx, sy: 99, leanMax: o.leanMax, gm: st.gm ?? 1, assist: null, bounce: st.bounce });
    if (!b._p || b._p.length < 2 * st.shape.N) b._p = new Float32Array(2 * Math.max(64, st.shape.N));
    function* go(s, sn) {
      const fin = s.y - cut < yL + 0.5, cands = [];
      for (let t = 0, n = fin ? KF : KC; t < n && budget > 0; t++) {
        budget--;
        restoreW(W, sn);
        putState(b, s); W.rs[0] = ((W.prand() * 4294967296) >>> 0) || 1;
        const r = runW(W, b, fin ? -1e9 : s.y - cut, maxN, h);
        yield;
        if (!r) continue;
        if (r.hit) { if (r.hit[0] === W.C.lander && r.hit[1] === k) return [r]; continue; }   // core slot k (not a filler slot)
        if (!fin) cands.push({ r, sn: snapW(W), d: Math.abs(r.end.x - aim(r.end.y)) + slow * r.n * h });
      }
      cands.sort((p, q) => p.d - q.d);
      for (const c of cands.slice(0, 4)) { if (budget <= 0) break; const rest = yield* go(c.r.end, c.sn); if (rest) return [c.r, ...rest]; }
      return null;
    }
    const s0 = { x: st.x, y: st.y, vx: st.vx || 0, vy: st.vy || 0, th: st.th || 0, w: st.w || 0, st: 0, ax: NaN, ay: NaN, _ct: null };
    const segs = yield* go(s0, []);
    if (!segs) return null;
    let n = 1; for (const g of segs) n += g.n;
    const xy = new Float32Array(3 * n), evs = []; xy[0] = st.x; xy[1] = st.y; xy[2] = st.th || 0;
    let at = 1;
    for (const g of segs) {
      xy.set(g.xy, 3 * at);
      for (let e = 0; e < g.eI.length; e++) evs.push({ i: g.eI[e] + at - 1, c: W.map.get(g.eC[e]), vn: g.eV[e], rn: g.eR[e], dw: g.eD[e] });
      at += g.n;
    }
    const end = segs[segs.length - 1].end;
    return { xy, n, stride: 3, h, evs, ev: 0, k, end: { vx: end.vx, vy: end.vy, w: end.w || 0 } };
  }
  const launch = (j) => {
    const b = j.body; if (!b || !b.alive || j.released) return;
    j.released = true;
    if (j.eng) j.eng.release(b);
    else { const P = j.path; P.ev = 0; Object.assign(b, { pin: false, landed: null, assist: null, x: P.xy[0], y: P.xy[1], th: P.xy[2], vx: j.st.vx || 0, vy: j.st.vy || 0, path: P, pt: 0 }); }
    if (j.o.onRelease) j.o.onRelease(b, j);
  };
  // o.need: the scene time the plan must be ready by (the planner works harder for it as that nears)
  H.plan = (S, B, src, k, o = {}) => {
    const W = H.world(S, B);
    const job = { k, B, W, o, src, st: B.state(src), ready: false, failed: false, path: null, body: null, released: false, tries: 0, gen: null };
    job.release = (body) => { job.body = body || job.body; if (job.body) job.body.pin = true; if (job.ready) launch(job); return job; };
    (S._s45j || (S._s45j = [])).push(job);
    return job;
  };
  // planner work for this step: private physics steps in proportion to the step's length (keeps pace at any frame
  // rate); a modest share each frame, twice that while the plan at the head of the queue is due within a second
  H.work = (S, base = 1250) => {
    const Q = S._s45j; if (!Q || !Q.length) return;
    const due = Q[0].o.need !== undefined && S.t > Q[0].o.need - 1;
    const budget = Math.round(base * (due ? 2 : 1) * Math.min(4, Math.max(0.25, (S.dt || 1 / 60) * 60)));
    let used = 0;
    while (Q.length && used < budget) {
      const j = Q[0], W = j.W;
      const TR = j.o.tries || TRIES;   // o.tries: a plan's own ladder of leans (e.g. a long sideways run)
      if (!j.gen) { if (!j.tries) syncRest(W, j.B); j.gen = planGen(W, j.st, j.k, Object.assign({}, TR[j.tries++], j.o)); }
      const s0 = W.steps, r = j.gen.next(); used += W.steps - s0 + 1;
      if (!r.done) continue;
      j.gen = null;
      if (r.value) { j.path = r.value; j.ready = true; j.readyT = S.t; Q.shift(); if (j.body) launch(j); }
      else if (j.tries >= TR.length) {   // all tries failed (rare): the engine's planner and its fallback steering
        Q.shift(); j.failed = true; j.ready = true; j.readyT = S.t; j.eng = j.B.plan(j.src, j.k);
        if (j.body) launch(j);
      }
    }
  };
  // the index where a planned run first drops below y, and the run's speed per index (for timing an interception)
  H.pathCross = (path, y) => { for (let i = 0; i < path.n; i++) if (path.xy[3 * i + 1] < y) return i; return -1; };
  return H;
})();
const H = AF.S45, { clamp, lerp, ease, TAU } = U;

// ===== copy and styles s5 adds (story.js has the question it extends, the WEB SEARCH / WEATHER API tools) =====
const TOOL_COL = '#7fd8ff';                                   // tool-sourced words, tool tokens, chutes (green stays for corrections)
AF.STYLE.tool = AF.STYLE.tool || { color: TOOL_COL, glow: 0.55 };
const TOKEN_TINT = '#a9e6ff';
const A = ST.AGENT;
const S5_COPY = {
  // the question (story.js's, one word longer) and an answer with a tabulated number in it
  prompt: [...A.prompt.slice(0, 6), { t: ' like', id: 588 }, ...A.prompt.slice(6)],          // Hey Chat, what's the weather like today?
  answer: ['Snowing', 'and', '4', 'degrees', ',', '2', 'below', 'average', '.'],
  slots: ['It', '2', 'cold', 'below', 'and', 'river', 'degrees', ',', 'glass', 'average', 'sunny', 'blue', 'Snowing', '.', 'above', 'rain'],
  // two racks of two tools, the upper one's result falls straight into the lower one. RESEARCH is itself a small agent:
  // half way down it hands the token to its own tool (WEB SEARCH, from story.js)
  rack: { left: { tools: ['RESEARCH', 'CALCULATOR'], sub: A.tools[0].name }, right: { tools: ['CLOCK', A.tools[1].name] } },
  // a spreadsheet that tabulates past temperatures for the day; its last row is the result
  table: { name: 'SPREADSHEET', head: ['yr', 'hi', 'lo'], rows: [['21', '8', '3'], ['22', '7', '5'], ['23', '9', '4'], ['24', '6', '5']], result: ['avg', '6', '−2'] },
  // the diverted tokens: prompt token, tool, what it makes (and what the upper tool of a rack makes first), and where
  // the result goes: 'text' straight into the answer, 'board' fed back into the board's lower half
  trips: [
    { tok: 5, tool: 'left', mid: { t: '39°F', id: 3270 }, out: { t: '4', id: 19 }, to: 'text' },              // weather → 39°F → 4
    { tok: 7, tool: 'right', mid: { t: '30 Nov', id: 1542 }, out: { t: ' Snowing', id: 49764 }, to: 'board' },  // today → 30 Nov → Snowing
    { tok: 6, tool: 'table', out: { t: ' 2', id: 17 }, to: 'board' },                                         // like → (tabulated) → 2
  ],
};
const P9 = S5_COPY.prompt, ANS = S5_COPY.answer, SL5 = S5_COPY.slots;

// ===== layout and timing =====
const RX = 7.7;                         // racks' centres (±)
const FUNNEL = (u) => (u >= 0 ? 1 : -1) * (0.5 + 0.06 * Math.abs(u));   // every flap leans toward the middle
const TOOL = { scale: 0.36, cols: 5, rows: 3, slots: 1, topPad: 0.6, slotH: 1.2, rowGap: 0.8, flapLen: 0.22, tokenK: 0.25, field: FUNNEL, labels: false };
const TGAP = 0.75;                      // between a rack's two tools (the lower one's name sits there)
// which prompt token lands on which answer word (measured over every pairing: all found quickly)
const LAND = { 0: 'degrees', 1: 'and', 2: 'average', 3: 'below', 4: '.', 8: ',' };
const DECOY = { 5: 'cold', 6: 'cold', 7: 'blue' };   // where a diverted token would have gone (it is caught before)
const SPAWN_X = [-3.4, -2.3, -1.2, -0.1, 1.0, -2.7, -3.2, 2.5, 3.4];   // fixed (never from text widths: plans must not depend on fonts)
const LAUNCH = 1.2;                     // speed (physics units) a new token leaves a chute into the main board
const DROP_IN = 1.0;                    // speed it leaves the out chute into its rack
const PULL_V = 3.2;                     // speed (world units/s) an arm hands a token to its chute
const ARM = 0.5;                        // an arm sets off this long before the token reaches it
const CRUNCH = 2.4;                     // the spreadsheet's tabulation
const PLAN_AT = 0.1;                    // when the main board's falls are queued for planning
const RETURN_TRIES = [{ sg: 1.2, leanMax: 0.8, budget: 400 }, { sg: 1.8, leanMax: 1.2, budget: 500 }, { sg: 2.6, leanMax: 1.8, budget: 700 }, { sg: 3.4, leanMax: 2.4, budget: 900 }];   // returns run sideways in few rows
const T = { fade: 0.3, cam1: 0.5, clear: 1.3, flip: 2.0, ask: 2.6, tools: 4.4 };
const DROPS = [[0, 7.2], [1, 7.8], [2, 8.4], [5, 9.2], [3, 9.9], [4, 10.5], [7, 11.2], [8, 12.0], [6, 13.0]];
const SEC = 28.5;
// rows of the main board: racks catch at the middle row, the spreadsheet a little lower; returns come in below
const rowY = (B, r) => B.fieldTop - r * B.DY;
const ROWS = { catch: 9.5, back: 11.5, tIn: 11.5, tOut: 15.5 };
const slotK = (w) => SL5.indexOf(w);
const tripOf = (i) => S5_COPY.trips.find((q) => q.tok === i);
const wordOf = (g) => String(g.t).trim();

// ---- chutes: a polyline with rounded corners (Chaikin), walked by arc length ----
function mkPath(pts, iters = 4) {
  let P = pts.map((p) => [p.x, p.y]);
  for (let it = 0; it < iters; it++) {
    const Q = [P[0]];
    for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1]; Q.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]); }
    Q.push(P[P.length - 1]); P = Q;
  }
  const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  return { P, L, len: L[L.length - 1], pts, end: { x: pts[pts.length - 1].x, y: pts[pts.length - 1].y } };
}
function along(path, t) {
  const sL = clamp(t) * path.len, L = path.L, P = path.P;
  let lo = 0, hi = L.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m] <= sL) lo = m; else hi = m; }
  const u = (sL - L[lo]) / Math.max(1e-9, L[hi] - L[lo]);
  return { x: lerp(P[lo][0], P[hi][0], u), y: lerp(P[lo][1], P[hi][1], u) };
}
// ---- a rack: two tool boards, one above the other, beside the main board; a chute out (from the main board's middle
// row, up the gap, into the upper tool's top) and, if its results are fed back, a chute back (from the lower tool's
// floor into the main board's lower half); on the left, RESEARCH's own small tool box (a sub-agent). ----
function makeRack(S, B, side, o = {}) {
  const s = side === 'left' ? -1 : 1, yC = rowY(B, ROWS.catch), yR = rowY(B, ROWS.back), cx = s * RX, cp = S5_COPY.rack[side];
  const feeds = S5_COPY.trips.some((q) => q.tool === side && q.to === 'board');
  const T1 = S.board(Object.assign({}, TOOL, { x: cx, y: 0 })); T1.setOffset(cx, yR + 0.85 + T1.H / 2);
  const T0 = S.board(Object.assign({}, TOOL, { x: cx, y: 0 })); T0.setOffset(cx, T1.top + TGAP + T0.H / 2);
  H.softSlots(H.stiff(T0)); H.softSlots(H.stiff(T1));
  const wall = s * (B.W / 2) + B.x, gx = s * (B.W / 2 + (RX - T0.W / 2 - B.W / 2) * 0.5), top = T0.top + 0.85, inX = cx - s * 0.6;
  const out = mkPath([{ x: wall, y: yC }, { x: gx, y: yC }, { x: gx, y: top }, { x: inX, y: top }, { x: inX, y: T0.top + 0.1 }]);
  const backPts = feeds ? [{ x: cx, y: T1.bottom - 0.02 }, { x: cx, y: yR + 0.3 }, { x: s * (RX - T1.W / 2 - 0.1), y: yR + 0.04 }, { x: wall, y: yR }, { x: wall - s * 0.45, y: yR }] : null;
  const R = { kind: 'rack', side, s, T0, T1, tools: [T0, T1], names: cp.tools, yC, yR, wall, out, back: backPts && mkPath(backPts, 3), backPts, k: o.k ?? 1, a: o.a ?? 1, nameA: o.nameA ?? 1, glowOut: 0, glowBack: 0 };
  if (cp.sub) {   // RESEARCH's own tool: a small box off its outer side, reached by a small arm at its first row
    const y = T0.fieldTop - 0.5 * T0.DY, edge = s < 0 ? T0.left : T0.right;
    R.sub = { name: cp.sub, edge, y, cx: edge + s * 0.8, size: 0.8, glow: 0, re: { x: edge - s * 1.05, y: T0.fieldTop - 1.5 * T0.DY } };
  }
  return R;
}
// ---- the spreadsheet: a panel below the left rack. A chute takes a token in from the main board's left side, it runs
// down the panel's right edge as the rows tick in, and the result goes back out into the board's lower half ----
function makeTable(S, B, o = {}) {
  const s = -1, wall = s * (B.W / 2) + B.x, yIn = rowY(B, ROWS.tIn), yOut = rowY(B, ROWS.tOut);
  const x1 = wall - 0.95, x0 = x1 - 3.55, top = yIn - 0.3, bot = yOut - 0.45, cur = x1 - 0.42;
  const inPath = mkPath([{ x: wall, y: yIn }, { x: cur + 0.1, y: yIn }, { x: cur, y: top - 0.32 }], 3);
  const outPath = mkPath([{ x: cur, y: yOut }, { x: wall - 0.2, y: yOut }, { x: wall - s * 0.45, y: yOut }], 2);
  return { kind: 'table', side: 'table', s, wall, yIn, yOut, x0, x1, top, bot, cur, inPath, outPath, name: S5_COPY.table.name, k: o.k ?? 1, a: o.a ?? 1, nameA: o.nameA ?? 1, fill: o.fill ?? 0, res: o.res ?? 0, glowIn: 0, glowOut: 0 };
}
// a chute: two thin walls either side of its centre line and a faint glow between (k: how much of it is drawn)
function tube(R, path, k, alpha, hot, rev, hw = 0.2) {
  if (!path || k <= 0.001 || alpha <= 0.003) return;
  const n = 40, Lw = [], Rw = [], C = [];
  for (let i = 0; i <= n; i++) {
    const t = rev ? 1 - (i / n) * k : (i / n) * k, p = along(path, t), q = along(path, Math.min(1, t + 0.004)), r0 = along(path, Math.max(0, t - 0.004));
    let dx = q.x - r0.x, dy = q.y - r0.y; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    Lw.push([p.x - dy * hw, p.y + dx * hw]); Rw.push([p.x + dy * hw, p.y - dx * hw]); C.push([p.x, p.y]);
  }
  R.path(C, { color: TOOL_COL, width: hw * 1.8, alpha: alpha * (0.06 + 0.1 * hot) });
  R.path(Lw, { color: TOOL_COL, width: 0.03, minPx: 1, alpha: alpha * (0.45 + 0.4 * hot) });
  R.path(Rw, { color: TOOL_COL, width: 0.03, minPx: 1, alpha: alpha * (0.45 + 0.4 * hot) });
}
const nameSize = (R) => Math.max(0.42, 13.5 / R.ppu);
// tool names (VT323, by each tool's outer corner); drawn under the boards so tokens pass over them
function drawNames(R, r) {
  const a = r.a * r.nameA * (r.T0 ? r.T0.alpha : 1); if (a <= 0.003) return;
  const size = nameSize(R);
  if (r.kind === 'table') { R.text(r.name, r.x0 + 0.05, r.top + 0.14, { font: 'mono', size, align: 'left', color: TOOL_COL, alpha: a * 0.92, glow: 0.35 }); return; }
  const al = r.s < 0 ? 'left' : 'right';
  r.tools.forEach((T, i) => R.text(r.names[i], r.s < 0 ? T.left + 0.05 : T.right - 0.05, T.top + 0.14, { font: 'mono', size, align: al, color: TOOL_COL, alpha: a * 0.92, glow: 0.35 }));
  if (r.sub) {   // the small agent's own tool, its name stacked over its box (short lines: it sits at the outer edge)
    const sz = Math.max(0.3, 11 / R.ppu), words = r.sub.name.split(' ');
    words.forEach((w, i) => R.text(w, r.sub.cx, r.sub.y + r.sub.size / 2 + 0.14 + (words.length - 1 - i) * sz * 1.05, { font: 'mono', size: sz, align: 'center', color: TOOL_COL, alpha: a * 0.85, glow: 0.3 }));
  }
}
function drawRack(S, R, r) {
  const a = r.a * r.T0.alpha; if (a <= 0.003) return;
  tube(R, r.out, r.k, a, r.glowOut);
  tube(R, r.back, r.k, a, r.glowBack, true);
  if (r.sub) {
    const b = r.sub, h = b.size / 2, x0 = b.cx - h, x1 = b.cx + h, y0 = b.y - h, y1 = b.y + h, ka = a * clamp(r.k * 1.5 - 0.3);
    if (ka > 0.003) {
      if (b.glow > 0.01) R.rect(x0, y0, b.size, b.size, { fill: `rgba(127,216,255,${(0.22 * b.glow * ka).toFixed(3)})` });
      R.path([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], { close: true, color: TOOL_COL, width: 0.03, minPx: 1, alpha: ka * (0.7 + 0.3 * b.glow) });
      R.line(b.edge, b.y, b.cx - r.s * h, b.y, { color: TOOL_COL, width: 0.025, minPx: 1, alpha: ka * 0.5 });   // its link to RESEARCH
    }
  }
}
// the spreadsheet: frame, grid lines, and its numbers as far as they have ticked in (fill 0..rows, res: the result row)
function drawTable(S, R, t) {
  const a = t.a; if (a <= 0.003) return;
  tube(R, t.inPath, t.k, a, t.glowIn);
  tube(R, t.outPath, t.k, a, t.glowOut);
  const ka = a * clamp(t.k * 1.4 - 0.2); if (ka <= 0.003) return;
  const C = S5_COPY.table, rows = C.rows.length + 2, x0 = t.x0, x1 = t.cur - 0.32, y1 = t.top, y0 = t.bot, rh = (y1 - y0) / rows, cw = (x1 - x0) / 3;
  R.path([[t.x0, y0], [t.x1, y0], [t.x1, y1], [t.x0, y1]], { close: true, color: TOOL_COL, width: 0.03, minPx: 1, alpha: ka * 0.75 });
  for (let i = 1; i < rows; i++) R.line(x0, y1 - i * rh, x1, y1 - i * rh, { color: TOOL_COL, width: 0.015, minPx: 0.7, alpha: ka * (i === rows - 1 ? 0.5 : 0.18) });
  for (let j = 1; j < 3; j++) R.line(x0 + j * cw, y0, x0 + j * cw, y1, { color: TOOL_COL, width: 0.015, minPx: 0.7, alpha: ka * 0.18 });
  const size = Math.min(rh * 0.72, Math.max(0.28, 11 / R.ppu)), cell = (txt, i, j, al, col, g) => R.text(txt, x0 + (j + 0.5) * cw, y1 - (i + 0.5) * rh, { font: 'mono', size, align: 'center', base: 'middle', color: col, alpha: al, glow: g });
  C.head.forEach((h, j) => cell(h, 0, j, ka * 0.6, AF.COL.sub, 0));
  C.rows.forEach((row, i) => {
    const f = clamp(t.fill - i); if (f <= 0) return;
    row.forEach((v, j) => {   // digits scramble, then settle
      const txt = f < 0.7 ? String((U.hash(i, j, Math.floor(f * 12)) % 90) + 10).slice(0, v.length) : v;
      cell(txt, i + 1, j, ka * (0.45 + 0.5 * f), f < 1 ? TOOL_COL : AF.COL.text, f < 1 ? 0.5 : 0);
    });
  });
  if (t.res > 0) C.result.forEach((v, j) => cell(v, rows - 1, j, ka * clamp(t.res), j === 2 ? TOOL_COL : AF.COL.sub, j === 2 ? 0.6 + 0.4 * (t.flash || 0) : 0));
}
// an arm: a line out of a port with a gripper that closes round the token
function drawArm(R, arm) {
  if (!arm || arm.a <= 0.01) return;
  const px = arm.px, py = arm.py, tx = arm.x, ty = arm.y, sc = arm.sc ?? 1;
  let dx = tx - px, dy = ty - py; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
  const nx = -dy, ny = dx, g = 0.24 * sc, bx = tx - dx * 0.21 * sc, by = ty - dy * 0.21 * sc, f = (0.3 * arm.grip + 0.12) * sc;
  const o = { color: TOOL_COL, width: 0.05 * sc, minPx: 1.3, alpha: arm.a };
  R.line(px, py, bx, by, o);
  R.path([[bx + nx * g + dx * f, by + ny * g + dy * f], [bx + nx * g, by + ny * g], [bx - nx * g, by - ny * g], [bx - nx * g + dx * f, by - ny * g + dy * f]], o);
}
const wideView = (S, L, B) => H.fitView(S, L, B.bottom, { w: 2 * (RX + 1.8 + 1.3) + 1.6 });
// on a narrow screen, frame one side's tools and half the main board (on a wide one this is the wide view)
function sideView(S, L, B, s) {
  const W = wideView(S, L, B), w = 14.6, asp = S.R.W / S.R.H, vw = Math.max(W.h * asp, w), edge = RX + 1.8 + (s < 0 ? 1.3 : 0.3);
  return { x: s * Math.max(0, edge + 0.6 - vw / 2), y: W.y, w, h: W.h };
}
function prevEnd(S) {
  if (typeof AF.ends.s4 === 'function') {
    try { const E = AF.ends.s4(S); if (E && E.B && E.L) return E; } catch (e) { console.error('s5: AF.ends.s4 failed, rebuilding', e); }
    S.phys.clear(); S.boards.length = 0; S.lines.length = 0;
  }
  const B = H.mainBoard(S), L = H.stdLine(S, B);
  L.set(ST.PROMPT, 'normal', { instant: true }); L.add(ST.PASSES[2], { style: 'lit', stagger: 0 }); L.snap();
  S.cam.set(H.stdView(B));
  return { B, L, toks: [] };
}
const buildTools = (S, B, o) => [makeRack(S, B, 'left', o), makeRack(S, B, 'right', o), makeTable(S, B, o)];
const drawTools = (S, R, list) => { for (const r of list) { if (r.kind === 'table') drawTable(S, R, r); else drawRack(S, R, r); } };

AF.ends.s5 = (S) => {
  const B = H.mainBoard(S, { slots: SL5 }), L = H.lens(H.stdLine(S, B));
  H.setExt(B, false); B.extAlpha = 0;   // the tools stand where the main board's endless field was
  L.set(P9, 'normal', { instant: true });
  const n0 = L.count; L.add(ANS, { style: 'lit', stagger: 0 }); L.snap();
  for (const tr of S5_COPY.trips) L.style(n0 + ANS.indexOf(wordOf(tr.out)), 'tool');
  const tools = buildTools(S, B, { fill: S5_COPY.table.rows.length, res: 1 });
  const toks = [];
  for (const i in LAND) toks.push(H.restIn(S, B, P9[i].id, slotK(LAND[i])));
  for (const tr of S5_COPY.trips) if (tr.to === 'board') toks.push(H.restIn(S, B, tr.out.id, slotK(wordOf(tr.out)), { color: TOKEN_TINT }));
  toks.forEach((t) => { t.settled = true; });
  S.cam.set(wideView(S, L, B));
  return { B, L, toks, tools: tools.filter((r) => r.tools).flatMap((r) => r.tools), apparatus: tools, draw: (S2, R) => { for (const r of tools) drawNames(R, r); drawTools(S2, R, tools); } };
};

AF.scene({
  id: 's5', title: 'Agents', sec: SEC, order: 5,
  enter(S) {
    const E = prevEnd(S), B = (S.B = H.edgeDividers(E.B)), L = (S.L = H.lens(E.L));
    const lower = [E.B2, E.B3].filter(Boolean), old = (E.toks || []).filter((t) => t && t.alive);
    S.tools = []; S.trips = []; S.toks = []; S.tags = [];
    H.natural(S); H.softSlots(H.stiff(B));
    // the main board's endless field leaves the physics now (it is still drawn) and fades out as the tools arrive in
    // its place, so every fall is planned on the board as it will be when it happens
    H.setExt(B, false);

    // ---- 1. the lower boards fall away, back to board 1, a new question, a new vocabulary ----
    S.at(T.fade, () => {
      const y0 = lower.map((b) => b.y), ty0 = old.map((t) => t.y);
      lower.forEach((b) => H.offBoard(b));   // leaving: out of the physics at once, only drawn as they go
      S.anim(1.6, (k) => {
        lower.forEach((b, i) => { b.alpha = 1 - k; b.labelAlpha = 1 - k; H.slide(b, b.x, y0[i] - 2.4 * k * k); });
        old.forEach((t, i) => { t.y = ty0[i] - 2.4 * k * k; t.alpha = 1 - k; });
      }, ease.sine, () => { lower.forEach((b) => b.remove()); old.forEach((t) => { t.alive = false; }); });
    });
    S.at(T.fade + 0.1, () => S.anim(0.8, (k) => { L.alpha = 1 - k; }, ease.sine));
    S.at(T.cam1, () => S.cam.to(H.stdView(B), 3.0, ease.io));
    S.at(T.clear, () => { L.set([]); L.alpha = 1; });
    S.at(T.flip, () => B.setLabels(SL5, { stagger: 0.05 }));
    S.at(T.ask, () => {
      L.add(P9, { stagger: 0.1 });
      S.n0 = L.count; L.add(ANS, { hidden: true, style: 'lit' });
    });

    // ---- 2. the tools slide in at the sides (the endless field makes way), chutes draw on, the camera widens ----
    S.at(T.tools - 0.5, () => S.anim(1.3, (k) => { B.extAlpha = 1 - k; }, ease.sine));
    S.at(T.tools, () => {
      for (const r of buildTools(S, B, { k: 0, a: 1, nameA: 0 })) {
        if (r.kind === 'rack') {
          const dx = r.s * 7.5, home = r.tools.map((Tb) => [Tb.x, Tb.y]);
          // arriving: out of the physics while they slide in, in once they stand in place
          r.tools.forEach((Tb, i) => { Tb.alpha = 0; H.offBoard(Tb); H.slide(Tb, home[i][0] + dx, home[i][1]); });
          r.tools.forEach((Tb, i) => S.later(i * 0.25, () => S.anim(1.6, (k) => { H.slide(Tb, home[i][0] + dx * (1 - k), home[i][1]); Tb.alpha = Math.min(1, k * 1.6); }, ease.out, () => H.onBoard(Tb))));
          r.T0.onLand = (b) => { const c = S.trips.find((q) => q.tok === b && q.r === r); if (c) toLower(c); };
          r.T1.onLand = (b) => { const c = S.trips.find((q) => q.tok === b && q.r === r); if (c) (c.tr.to === 'text' ? toText : backOut)(c); };
        } else S.anim(1.2, (k) => { r.a = k; }, ease.sine);
        S.later(1.5, () => S.anim(1.2, (k) => { r.k = k; }, ease.io));
        S.later(2.0, () => S.anim(0.8, (k) => { r.nameA = k; }, ease.sine));
        S.tools.push(r);
      }
      S.cam.to(wideView(S, L, B), 2.4, ease.io);
    });

    // ---- 3. plans: every planned fall is worked out ahead, from fixed release points, each a few seconds before it is
    // needed (so the work is spread over the scene); a tool's falls and its return when its token drops ----
    const th0 = P9.map(() => S.rand(0, TAU));
    const jobs = (S.jobs = {}), dropAt = Object.fromEntries(DROPS);
    // the main board's falls queue up early, in the order they drop: the planner takes a small share of each frame
    S.at(PLAN_AT, () => DROPS.forEach(([i]) => {
      const tr = tripOf(i), c = tr && S.trips.find((q) => q.tr === tr), k = slotK(tr ? DECOY[i] : LAND[i]);
      const job = H.plan(S, B, { kind: 1, tok: P9[i].id, x: SPAWN_X[i], y: B.spawnY, th: th0[i], R: B.tokenR }, k, { need: dropAt[i] + 0.9 });
      if (c) c.jM = job; else jobs[i] = job;
    }));
    for (const tr of S5_COPY.trips) {
      const i = tr.tok, s = tr.tool === 'right' ? 1 : -1, c = { tr, i, s, state: 'wait', thT: th0[i] - s * 2.1, thB: th0[i] + s * 1.3, thS: th0[i] + s * 0.7 };
      // once the tools stand in place and its token drops: the return into the main board (its start, a chute's mouth,
      // is fixed) and the falls through a rack; a lower tool's fall starts where the upper one's ends, so it waits for it
      S.at(Math.max(T.tools + 2.2, dropAt[i]), () => {
        const r = (c.r = S.tools.find((q) => q.side === c.tr.tool)), back = r.kind === 'table' ? r.outPath : r.back, t0 = dropAt[i];
        c.catchY = r.kind === 'table' ? r.yIn : r.yC;
        if (r.kind === 'rack') {
          c.jT0 = H.plan(S, r.T0, { kind: 1, tok: P9[c.i].id, x: r.out.end.x, y: r.out.end.y, th: c.thT, vx: 0, vy: -DROP_IN, w: 0, R: B.tokenR }, 0, { need: t0 + 4.5 });
          if (r.sub) c.jSub = H.plan(S, r.T0, { kind: 1, tok: P9[c.i].id, x: r.sub.re.x, y: r.sub.re.y, th: c.thS, vx: -r.s * 1.0, vy: 0, w: 0, R: B.tokenR }, 0, { need: t0 + 5.5 });
        }
        if (c.tr.to === 'board') c.jR = H.plan(S, B, { kind: 1, tok: c.tr.out.id, x: back.end.x, y: back.end.y, th: c.thB, vx: -r.s * LAUNCH, vy: 0, w: 0, R: B.tokenR }, slotK(wordOf(c.tr.out)), { tries: RETURN_TRIES, need: t0 + 6.0 });
      });
      S.trips.push(c);
    }

    // ---- 4. the question's tokens drop ----
    DROPS.forEach(([i, t]) => S.at(t, () => {
      const tr = tripOf(i), c = tr && S.trips.find((q) => q.tr === tr);
      const tok = H.wordToken(S, L, i, { R: B.tokenR, to: { x: SPAWN_X[i], y: B.spawnY }, th: th0[i], done: (tk) => { (c ? c.jM : jobs[i]).release(tk); tk.lit = 0.6; } });
      tok.wn = i;
      if (c) { c.tok = tok; c.state = 'falling'; } else { tok.ai = ANS.indexOf(LAND[i]); S.toks.push(tok); }
    }));

    const spd = () => S.phys.speed;
    // ---- an arm out of a port: reaches to meet a token where its run crosses a row, just as it gets there ----
    S.reach = (c, arm, x, y, dur) => { c.arm = arm; S.anim(Math.max(0.05, dur), (k) => { arm.a = Math.min(1, k * 3); arm.x = lerp(arm.px, x, k); arm.y = lerp(arm.py, y, k); }, ease.out); };
    // main board: grip, pull to the port, then on into the tool (a rack's out chute, or the spreadsheet's in chute)
    S.grab = (c) => {
      const tok = c.tok, r = c.r, s = r.s; H.freeze(tok); c.state = 'arm'; tok.lit = 1;
      if (!c.arm) S.reach(c, { px: r.wall, py: c.catchY, x: r.wall, y: c.catchY, a: 0, grip: 1 }, tok.x, tok.y, 0.3);
      if (c.tr.to === 'text') S.focus(s);
      const xc = tok.x, y0 = tok.y, thA = tok.th, len = Math.hypot(r.wall - xc, c.catchY - y0), sD = H.hermite(len, 0.85, 0, PULL_V);
      S.later(c.arm.a < 1 ? 0.3 : 0, () => {
        c.arm.x = xc; c.arm.y = y0;
        S.anim(0.18, (k) => { c.arm.grip = 1 - k; }, ease.io, () => {
          S.anim(0.85, (k) => { const u = sD(k) / Math.max(1e-6, len); tok.x = lerp(xc, r.wall, u); tok.y = lerp(y0, c.catchY, u); tok.th = thA - s * 0.9 * u; tok.scale = 1 + 0.18 * Math.sin(Math.PI * Math.min(1, k * 1.25)); c.arm.x = tok.x; c.arm.y = tok.y; }, ease.lin, () => {
            c.arm = null; tok.scale = 1;
            if (r.kind === 'table') { tabulate(c); return; }
            c.state = 'out';
            const thB = tok.th, th1 = c.thT + TAU * Math.round((thB - s * 4 - c.thT) / TAU), sO = H.hermite(r.out.len, 1.6, PULL_V, DROP_IN * spd());
            S.anim(1.6, (k) => { const p = along(r.out, sO(k) / r.out.len); tok.x = p.x; tok.y = p.y; tok.th = lerp(thB, th1, k); r.glowOut = Math.sin(Math.PI * k); }, ease.lin, () => {
              r.glowOut = 0; c.state = 'tool0'; c.jT0.release(tok);
            });
          });
        });
      });
    };
    // RESEARCH's own tool: a small arm takes the token out of its first row into the WEB SEARCH box and back in
    S.subGrab = (c) => {
      const tok = c.tok, r = c.r, b = r.sub, s = r.s; H.freeze(tok); c.state = 'sub';
      if (!c.arm) S.reach(c, { px: b.edge, py: b.y, x: b.edge, y: b.y, a: 0, grip: 1, sc: 0.6 }, tok.x, tok.y, 0.2);
      const xc = tok.x, y0 = tok.y, thA = tok.th, thE = c.thS + TAU * Math.round((thA + s * 2 - c.thS) / TAU);
      S.later(c.arm.a < 1 ? 0.2 : 0, () => {
        S.anim(0.14, (k) => { c.arm.grip = 1 - k; }, ease.io, () => {
          S.anim(0.5, (k) => { tok.x = lerp(xc, b.cx, k); tok.y = lerp(y0, b.y, k); tok.th = thA + s * 0.6 * k; tok.scale = 1 + 0.15 * Math.sin(Math.PI * k); c.arm.x = tok.x; c.arm.y = tok.y; c.arm.a = 1 - k; }, ease.io, () => {
            c.arm = null; tok.lit = 1.4;
            const rr = Math.min(0.16, b.size * 0.22);
            S.anim(0.55, (k) => { const a = TAU * k; b.glow = Math.sin(Math.PI * k); tok.x = b.cx + s * rr * Math.sin(a); tok.y = b.y + rr * (1 - Math.cos(a)) * 0.5 - rr * 0.5 * Math.sin(a * 0.5) ** 2; tok.th = lerp(thA + s * 0.6, thA + s * 1.4, k); }, ease.sine, () => {
              b.glow = 0;
              const x1 = tok.x, y1 = tok.y, len = Math.hypot(b.re.x - x1, b.re.y - y1), sR = H.hermite(len, 0.45, 0, 1.0 * spd()), th1 = tok.th;
              S.anim(0.45, (k) => { const u = sR(k) / Math.max(1e-6, len); tok.x = lerp(x1, b.re.x, u); tok.y = lerp(y1, b.re.y, u); tok.th = lerp(th1, thE, k); tok.scale = 1; }, ease.lin, () => {
                tok.lit = 1; c.state = 'tool0b'; c.jSub.release(tok);
              });
            });
          });
        });
      });
    };
    // a new token where an old one was: same place and motion, its own shape, flashing as it changes, its word beside it
    const swap = (c, old, g) => {
      const nt = S.token({ id: g.id, x: old.x, y: old.y, th: old.th, R: B.tokenR, morph: 0, lit: 1.6, color: TOKEN_TINT, idAlpha: 0, pin: true });
      old.alive = false; c.tok = nt; nt.word = wordOf(g);
      S.tags.push({ tok: nt, a: 0 });
      S.anim(0.4, (k) => { nt.morph = k; nt.lit = 1.6 - 0.6 * k; }, ease.out);
      return nt;
    };
    // upper tool → lower tool: on landing it becomes the upper tool's result and drops straight through the open tray
    // into the lower tool, on its planned run (worked out from where the upper run ends)
    const toLower = (c) => {
      const r = c.r, old = c.tok; if (c.state !== 'tool0' && c.state !== 'tool0b') return;
      r.T0.openSlots(true, [0]); r.T0.light(0, 1.2);
      const nt = swap(c, old, c.tr.mid);
      c.state = 'tool1'; c.closeT0 = true;
      if (!c.jT1) c.jT1 = H.plan(S, r.T1, { kind: 1, tok: c.tr.mid.id, x: old.x, y: old.y, th: old.th, vx: old.vx, vy: old.vy, w: old.w || 0, R: B.tokenR }, 0);
      c.jT1.release(nt);
    };
    // a chute into the main board's lower half, arriving at the speed its planned fall starts with
    const feedBack = (c, nt, path, D, v0, glow) => {
      const r = c.r, s = r.s, sB = H.hermite(path.len, D, v0, LAUNCH * spd()), thA = nt.th, th2 = c.thB + TAU * Math.round((thA + s * 5 - c.thB) / TAU);
      c.state = 'back'; nt.ai = ANS.indexOf(wordOf(c.tr.out)); nt.tool = true; S.toks.push(nt);
      S.anim(D, (k) => { const p = along(path, sB(k) / path.len); nt.x = p.x; nt.y = p.y; nt.th = lerp(thA, th2, k); glow(Math.sin(Math.PI * k), k); }, ease.lin, () => { glow(0, 1); c.state = 'main'; nt.morph = 1; c.jR.release(nt); });
    };
    // lower tool → fed back: on landing it becomes the final result, drops through the tray into the back chute and on
    // into the main board's lower half
    const backOut = (c) => {
      const r = c.r, old = c.tok; if (c.state !== 'tool1') return;
      const v0 = Math.hypot(old.vx, old.vy) * spd();
      r.T1.openSlots(true, [0]); r.T1.light(0, 1.2);
      const nt = swap(c, old, c.tr.out);
      feedBack(c, nt, mkPath([{ x: nt.x, y: nt.y }, ...r.backPts], 3), 1.6, v0, (g, k) => { r.glowBack = g; if (k > 0.3 && r.T1.floor[0].on === false) r.T1.openSlots(false, [0]); });
    };
    // lower tool → straight into the answer: on landing it becomes the final result and is lifted out of the tray and
    // written into its place in the sentence at once (it never goes back through the board)
    const toText = (c) => {
      const r = c.r, old = c.tok; if (c.state !== 'tool1') return;
      r.T1.light(0, 1.2);
      const nt = swap(c, old, c.tr.out); H.freeze(nt);
      const at = S.n0 + ANS.indexOf(wordOf(c.tr.out)), x0 = nt.x, y0 = nt.y, th0 = nt.th, D = 1.35;
      c.state = 'text';
      S.anim(D, (k) => {
        const p = L.pos(at), d = H.toDrawn(L, { x: p.x, y: p.y }), e = ease.io(k), u = 1 - e;
        const cx1 = x0, cy1 = y0 + 3.2, cx2 = d.x + r.s * 1.2, cy2 = d.y + 1.4;   // up out of the tray, over, down onto its place
        nt.x = u * u * u * x0 + 3 * u * u * e * cx1 + 3 * u * e * e * cx2 + e * e * e * d.x;
        nt.y = u * u * u * y0 + 3 * u * u * e * cy1 + 3 * u * e * e * cy2 + e * e * e * d.y;
        nt.th = th0 + r.s * 3 * e; nt.scale = lerp(1, 0.7, e); nt.lit = 1 + 0.6 * e;
      }, ease.lin, () => {
        L.reveal(at, { style: 'tool' }); L.hl(at, 1);
        const w = L.words[at]; if (w) { w.k = 1; w.alpha = 1; }
        S.got = S.got || {}; S.got[ANS.indexOf(wordOf(c.tr.out))] = { w: wordOf(c.tr.out), k: -1, want: -1, text: true };
        S.anim(0.3, (k) => { nt.alpha = 1 - k; }, ease.sine, () => { nt.alive = false; });
        c.state = 'done'; S.home(); S.checkDone();
      });
    };
    // the spreadsheet: in through its chute, then down the panel's right edge while the rows tick in, the result row
    // lights, and it leaves as the result, out into the main board's lower half
    const tabulate = (c) => {
      const t = c.r, tok = c.tok; c.state = 'table';
      const thA = tok.th, sI = H.hermite(t.inPath.len, 0.7, PULL_V, 0.6);
      S.anim(0.7, (k) => { const p = along(t.inPath, sI(k) / t.inPath.len); tok.x = p.x; tok.y = p.y; tok.th = thA + 1.2 * k; t.glowIn = Math.sin(Math.PI * k); }, ease.lin, () => {
        t.glowIn = 0; tok.lit = 1.3;
        const yA = tok.y, n = S5_COPY.table.rows.length;
        S.anim(CRUNCH, (k) => {
          t.fill = n * clamp(k / 0.8); t.res = clamp((k - 0.8) / 0.12); t.flash = Math.sin(Math.PI * clamp((k - 0.8) / 0.2));
          tok.y = lerp(yA, t.yOut, ease.io(k)); tok.th = thA + 1.2 + 2.5 * k;
        }, ease.lin, () => {
          t.flash = 0;
          const nt = swap(c, tok, c.tr.out); H.freeze(nt);
          feedBack(c, nt, t.outPath, 0.8, 0.6, (g) => { t.glowOut = g; });
        });
      });
    };
    // camera (narrow screens): over to the left tools when the token whose result goes straight into the text is
    // caught (they then show RESEARCH's own tool, the result written into the answer and the spreadsheet), back to the
    // wide view when every trip is home
    S.focusSide = 0;
    S.focus = (s) => { if (S.focusSide === s) return; S.focusSide = s; S.cam.to(sideView(S, L, B, s), 1.4, ease.io); };
    S.home = () => { if (S.trips.every((q) => q.state === 'done')) S.later(0.6, () => { S.focusSide = 0; S.cam.to(wideView(S, L, B), 2.2, ease.io); }); };
    S.checkDone = () => {
      if (S.doneT === undefined && Object.keys(S.got || {}).length === ANS.length) {   // the whole answer is in: read it once more
        S.doneT = S.t;
        S.later(2.0, () => ANS.forEach((_, j) => S.later(j * 0.08, () => L.hl(S.n0 + j, 0.9))));
      }
    };

    // ---- 5. the answer is written after the question in sentence order; tool words in cyan ----
    B.onLand = (b, k) => {
      if (b.kind !== 1 || b.ai === undefined || b.ai < 0) return;
      const at = S.n0 + b.ai, from = H.toNative(L, { x: B.binX(k), y: B.bottom + B.slotH * 0.55 });
      L.reveal(at, { from, style: b.tool ? 'tool' : 'lit', flyDur: 1.1 });
      S.got = S.got || {}; S.got[b.ai] = { w: B.labels[k].t, k, want: slotK(ANS[b.ai]) };
      const c = S.trips.find((q) => q.tok === b); if (c) { c.state = 'done'; S.home(); }
      S.checkDone();
    };
  },
  update(S) {
    H.work(S);
    const B = S.B, sp = S.phys.speed;
    for (const c of S.trips) {
      const tok = c.tok, r = c.r;
      // a lower tool's fall is planned as soon as the upper run it continues is known
      const par = r && r.kind === 'rack' && (r.sub ? c.jSub : c.jT0);
      if (par && par.ready && par.path && !c.jT1) { const P = par.path, n = P.n - 1; c.jT1 = H.plan(S, r.T1, { kind: 1, tok: c.tr.mid.id, x: P.xy[3 * n], y: P.xy[3 * n + 1], th: P.xy[3 * n + 2], vx: P.end.vx, vy: P.end.vy, w: P.end.w, R: B.tokenR }, 0, { need: S.t + 3 }); }
      if (c.closeT0 && tok && !tok.pin && tok.y < r.T0.bottom - 1.1) { r.T0.openSlots(false, [0]); c.closeT0 = false; }
      // intercepts: an arm on the main board's side; RESEARCH's small arm at its first row
      const watch = c.state === 'falling' && r ? { y: c.catchY, arm: () => ({ px: r.wall, py: c.catchY, a: 0, grip: 1 }), go: () => S.grab(c), lead: ARM }
        : c.state === 'tool0' && r && r.sub ? { y: r.sub.y, arm: () => ({ px: r.sub.edge, py: r.sub.y, a: 0, grip: 1, sc: 0.6 }), go: () => S.subGrab(c), lead: ARM * 0.7 } : null;
      if (!watch) continue;
      const P = tok.path;
      if (P && P.stride === 3) {
        if (c.icFor !== P) { c.icFor = P; c.ic = H.pathCross(P, watch.y); }
        if (c.ic > 0) {
          const left = (c.ic * P.h - tok.pt) / sp;
          if (!c.arm && left <= watch.lead) S.reach(c, watch.arm(), P.xy[3 * c.ic], P.xy[3 * c.ic + 1], left);
          if (left <= 0) watch.go();
          continue;
        }
      }
      if (!tok.pin && tok.y < watch.y) watch.go();   // no run to read (fallback steering): catch it as it passes
    }
    for (const tok of S.toks) if (H.settleWhenStill(S, tok, B)) { const l0 = tok.lit || 0; S.anim(1.2, (k) => { tok.lit = l0 * (1 - k); }, ease.sine); }
    for (const g of S.tags) g.a = !g.tok.alive ? 0 : g.tok.settled ? Math.max(0, g.a - S.dt * 0.8) : Math.min(1, g.a + S.dt * 3);
  },
  under(S, R) { for (const r of S.tools) drawNames(R, r); },
  draw(S, R) {
    drawTools(S, R, S.tools);
    for (const c of S.trips) drawArm(R, c.arm);
    for (const g of S.tags) {
      if (g.a <= 0.01 || !g.tok.alive || (g.tok.alpha ?? 1) < 0.05) continue;
      const size = Math.max(0.36, 13 / R.ppu), r = g.tok.shape.R * (g.tok.scale ?? 1);
      R.text(g.tok.word, g.tok.x + r + 0.12, g.tok.y + r + 0.06, { font: 'mono', size, color: TOOL_COL, alpha: g.a * (g.tok.alpha ?? 1), glow: 0.4 });
    }
  },
});
})();
