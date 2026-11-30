// s4 reasoning: the model re-checks its own draft. From s3's end (one trained board, the answer in its slots) the
// answer greys into a draft and the camera pulls back to show a second board below the first; the slot floors open and
// the same tokens fall again, through the second board, and each landing word replaces its grey word in place, lit,
// the one that changed in green ("predicts"). Pull back again: a third board, another check ("patterns").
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
const H = AF.S45, { clamp, lerp, ease } = U;

// ===== s4 =====
const GAP = 1.2;                                           // between stacked boards
// each check has its own trained field, across its whole endless field: smooth noise like board 1's, a different look,
// firm (every flap tilted at least 0.35) so the low-bounce tokens roll off instead of stopping on a level flap
const firm = (f, m) => (u, v) => { const a = f(u, v); return Math.sign(a || 1) * (m + Math.abs(a) * (1 - m)); };
const FIELDS = [AF.FIELD.trained, firm(AF.FIELD.noise(8191), 0.35), firm(AF.FIELD.noise(9203), 0.35)];
const STEP = 0.9;                                          // seconds between one slot opening and the next
const FLY = 1.15;                                          // a landed word's flight up into the sentence
const T = { draft1: 0.8, zoom1: 1.6, zoom1Dur: 3.8, drop1: 5.8, draft2: 16.4, zoom2: 17.2, zoom2Dur: 4.2, drop2: 21.8, glow: 31.8 };
const SEC = 36;

// s3's end, if s3 doesn't say: the trained board, the question's tokens in the answer's slots, prompt + answer (lit)
function endS3(S) {
  const B = H.mainBoard(S), L = H.stdLine(S, B);
  L.set(ST.PROMPT, 'normal', { instant: true });
  L.add(ST.ANSWER, { style: 'lit', stagger: 0 }); L.snap();
  ST.PROMPT.forEach((p, i) => H.restIn(S, B, p.id, B.slotOf(ST.ANSWER[i])));
  S.cam.set(H.stdView(B));
  return { B, L };
}
function prevEnd(S) {
  if (typeof AF.ends.s3 === 'function') {
    try { const E = AF.ends.s3(S); if (E && E.B && E.L) return E; } catch (e) { console.error('s4: AF.ends.s3 failed, rebuilding it', e); }
    S.phys.clear(); S.boards.length = 0; S.lines.length = 0;
  }
  return endS3(S);
}
const lower = (S, above, field) => H.edgeDividers(S.board(Object.assign({ below: above, gap: GAP, slots: ST.SLOTS, field }, ST.BOARD)));
// the line: prompt + one answer (the last check), lit, the word it changed in green
function writeLine(L, pass) {
  L.set(ST.PROMPT, 'normal', { instant: true });
  const n = L.count; L.add(ST.PASSES[pass], { style: 'lit', stagger: 0 });
  if (pass > 0) ST.PASSES[pass].forEach((w, i) => { if (w !== ST.PASSES[pass - 1][i]) L.style(n + i, 'correct'); });
  L.snap();
  return n;
}

// ===== reasoning level, beside each board (copy s4 adds: not in story.js) =====
const LEVEL_COPY = { caption: 'REASONING', levels: ['LOW', 'MEDIUM', 'HIGH'] };
const LV_GAP = 0.35;    // world: the least gap between a label and its board's core
const LV_OUT = 0.8;     // how far out into the fading endless field (× B.ext) the labels sit when the screen has room
const LV_EDGE = 16;     // px: the screen gutter a label keeps
// label metrics in px (sizes are screen-fixed so a zoomed-out stack stays legible: the caption never below ~2% of the
// screen height). Reused object; widths come from the shared (font-aware) measure cache.
const LVM = { H: -1, cs: 0, ls: 0, sw: 0, sh: 0, sg: 0, mw: 0, pad: 0, bw: 0 };
function lvMetrics(R) {
  const M = LVM, cs = Math.max(14, R.H * 0.02), ls = cs * 1.12;
  M.cs = cs; M.ls = ls; M.sw = ls * 0.42; M.sh = ls * 0.62; M.sg = ls * 0.2; M.mw = 3 * M.sw + 2 * M.sg; M.pad = cs * 0.4;
  let ww = 0; for (const w of LEVEL_COPY.levels) ww = Math.max(ww, AF.measure(w, 'mono', 400) * ls);
  M.bw = Math.max(AF.measure(LEVEL_COPY.caption, 'mono', 400) * cs, ww + ls * 0.35 + M.mw);   // one column width for all three
  return M;
}
// where the labels' (right-aligned) column sits: out past the bright part of the field when there is room, never
// past the screen's left gutter (so it rides in from the edge while the camera is still close), never over the core
// unless the screen is too narrow even for that (levelView leaves a gutter so it isn't at a hold)
function lvRight(R, B, M) {
  const ppu = R.ppu, lo = R.view.x0 + (LV_EDGE + M.bw + M.pad) / ppu;
  return Math.max(lo, B.left - LV_GAP - LV_OUT * B.ext);
}
// a label: "REASONING" over the level word and a 3-segment meter (one segment per level), on a dark backing at the
// board's top-left. lit: the level being worked (bright, a little glow); 0 = an earlier level (dim)
function levelBlock(R, B, i, a, lit, M) {
  const ppu = R.ppu, xr = lvRight(R, B, M), sx = R.X(xr), sy = R.Y(B.top);
  const { cs, ls, sw, sh, sg, mw, pad, bw } = M;
  const y1 = sy + cs * 0.85, y2 = y1 + ls * 1.3, c = R.ctx;
  c.save(); c.globalAlpha = 0.8 * a; c.fillStyle = '#000'; c.fillRect(sx - bw - pad, sy - pad * 0.6, bw + 2 * pad, y2 + ls * 0.3 + pad - (sy - pad * 0.6)); c.restore();
  R.screenText(LEVEL_COPY.caption, sx, y1, { font: 'mono', size: cs, align: 'right', color: AF.COL.mute, alpha: a * (0.7 + 0.3 * lit) });
  const col = AF.mixHex(AF.COL.mute, AF.COL.text, lit), k = a * (0.6 + 0.4 * lit);
  c.save();
  for (let j = 0; j < 3; j++) {   // the meter
    const x0 = sx - mw + j * (sw + sg), y0 = y2 - sh + ls * 0.02;
    if (j <= i) { c.globalAlpha = k; c.fillStyle = col; c.fillRect(Math.round(x0), Math.round(y0), Math.round(sw), Math.round(sh)); }
    else { c.globalAlpha = a * 0.6; c.strokeStyle = AF.COL.mute; c.lineWidth = 1; c.strokeRect(Math.round(x0) + 0.5, Math.round(y0) + 0.5, Math.round(sw) - 1, Math.round(sh) - 1); }
  }
  c.restore();
  R.screenText(LEVEL_COPY.levels[i], sx - mw - ls * 0.35, y2, { font: 'mono', size: ls, align: 'right', color: col, alpha: k, glow: 0.8 * lit });
}
// the labels ride on the sentence line's drawing (drawn after the boards, under the tokens), so a scene that takes over
// s4's end (s5) draws them without knowing about them, and they fade with the lower boards. lv.own: s4 itself, where
// LOW shows before board 2 has appeared
function attachLevels(L, boards, st) {
  if (L._lv) return Object.assign(L._lv, { boards }, st);
  const lv = (L._lv = Object.assign({ boards, a: [0, 0, 0], lit: [0, 0, 0], own: false }, st));
  const prev = L.draw;
  L.draw = function (R) {
    const v = this._lv, B2 = v.boards[1], B3 = v.boards[2], f2 = B2.visible ? B2.alpha : 0, f3 = B3.visible ? B3.alpha : 0;
    if (Math.max(v.a[0], v.a[1] * f2, v.a[2] * f3) > 0.003) {
      const M = lvMetrics(R);
      for (let i = 0; i < 3; i++) { const a = v.a[i] * (i === 0 ? (v.own ? 1 : f2) : i === 1 ? f2 : f3); if (a > 0.003) levelBlock(R, v.boards[i], i, a, v.lit[i], M); }
    }
    return prev.call(this, R);
  };
  return lv;
}
// a stack view with room for the labels: fitView, plus on a screen too narrow for the column a gutter on the left
function levelView(S, L, B, yb) {
  const v = H.fitView(S, L, yb), R = S.R, asp = R.W / R.H, span = Math.max(v.h, v.w / asp), vw = span * asp, ppu = R.H / span;
  const M = lvMetrics(R), need = B.left - LV_GAP - (LV_EDGE + M.bw + M.pad) / ppu;
  if (need < v.x - vw / 2) v.x = need + vw / 2;
  return v;
}

AF.ends.s4 = (S) => {
  const B1 = H.mainBoard(S, { field: FIELDS[0] }), B2 = lower(S, B1, FIELDS[1]), B3 = lower(S, B2, FIELDS[2]);
  [B1, B2, B3].forEach((B) => H.softSlots(H.stiff(B)));
  const L = H.lens(H.stdLine(S, B1));
  writeLine(L, 2);
  const toks = ST.PROMPT.map((p, i) => H.restIn(S, B3, p.id, B3.slotOf(ST.PASSES[2][i])));
  toks.forEach((t, i) => { t.wn = i; t.settled = true; });
  attachLevels(L, [B1, B2, B3], { a: [1, 1, 1], lit: [0, 0, 1] });   // HIGH lit, LOW and MEDIUM dim
  S.cam.set(levelView(S, L, B1, B3.bottom));
  return { B: B1, B1, B2, B3, L, toks, boards: [B1, B2, B3] };
};

AF.scene({
  id: 's4', title: 'Reasoning', sec: SEC, order: 4,
  enter(S) {
    const E = prevEnd(S), B1 = H.edgeDividers(E.B), L = (S.L = H.lens(E.L));
    H.natural(S);   // real drops: no speed cap, small bounces; the flaps below are stiff (H.stiff)
    const toks = (S.toks = ST.PROMPT.map((p, i) => H.findTok(S, p.id) || H.restIn(S, B1, p.id, B1.slotOf(ST.ANSWER[i]))));
    toks.forEach((t, i) => { H.freeze(t); t.wn = i; t.lit = t.lit || 0; if (!t.landed) t.landed = { lander: B1.lander, k: B1.binOf(t.x), t: 0 }; });
    const B2 = (S.B2 = lower(S, B1, FIELDS[1])), B3 = (S.B3 = lower(S, B2, FIELDS[2]));
    S.B1 = B1; [B1, B2, B3].forEach((B) => H.softSlots(H.stiff(B)));
    for (const B of [B2, B3]) { B.alpha = 0; B.labelAlpha = 0; }
    const n0 = (S.n0 = L.count - ST.ANSWER.length);   // the answer is the end of s3's line; checks replace it in place
    const lv = (S.lv = attachLevels(L, [B1, B2, B3], { a: [0, 0, 0], lit: [1, 0, 0], own: true }));
    // a level lights as its pass starts (the one before dims)
    const light = (i) => { const l0 = lv.lit.slice(); S.anim(0.6, (k) => { lv.lit[i] = lerp(l0[i], 1, k); if (i > 0) lv.lit[i - 1] = lerp(l0[i - 1], 0, k); }, ease.sine); };
    S.marks = []; S.flyers = [];
    // s3 leaves its tokens in the same rest pose this scene uses; any that aren't (another s3) roll there now
    toks.forEach((t) => { if (!H.atRest(t, B1, t.landed.k)) S.at(0.1, () => H.settleTo(S, t, B1, t.landed.k, 0.8)); });

    // the answer greys into a draft, word by word
    const toDraft = () => ST.ANSWER.forEach((_, j) => S.later(j * 0.085, () => { const w = L.words[n0 + j]; if (w) { w.style = 'draft'; w.alpha = 0.25; w.hl = 0; } }));
    // pull back to show the next board (it fades in as it comes into view)
    const reveal = (B, dur) => {
      S.cam.to(levelView(S, L, B1, B.bottom), dur, ease.io);
      S.later(dur * 0.22, () => S.anim(dur * 0.5, (k) => { B.alpha = k; }, ease.sine));
      S.later(dur * 0.45, () => S.anim(dur * 0.4, (k) => { B.labelAlpha = k; }, ease.sine));
    };
    // plan a whole check ahead, each fall from where its token rests: the planner's copy of the board below has no
    // floor above it, so the run starts with the token dropping straight out of its slot (no jump when it is let go)
    const plan = (from, to, pass) => toks.map((tok, i) => {
      const k = tok.landed ? tok.landed.k : from.binOf(tok.x), k2 = to.slotOf(ST.PASSES[pass][i]);
      const job = H.plan(S, to, { kind: 1, tok: tok.tok, shape: tok.shape, x: tok.x, y: tok.y, th: tok.th, vx: 0, vy: 0, w: 0 }, k2, {
        need: (pass === 1 ? T.drop1 : T.drop2) + i * STEP,
        onRelease: (b) => { from.openSlots(true, [k]); from.light(k, 1.3); Object.assign(b, { lit: 1, from: { B: from, k }, goal: { B: to, k: k2, pass }, sT: 0, still: 0, settled: false }); },
      });
      Object.assign(job, { tok, i });
      return job;
    });
    const drop = (job) => job.release(job.tok);
    // a token landing on its slot sends its word up into the sentence, onto the grey word in that place: the grey
    // word dissolves as it arrives and the new one takes its place, lit, or green where the check changed it
    const onLand = (B) => (b, k) => {
      if (b.kind !== 1 || b.wn === undefined || !b.goal || b.goal.B !== B) return;
      const p = b.goal.pass, i = b.wn, w = B.labels[k].t;
      const style = w !== ST.PASSES[p - 1][i] ? 'correct' : 'lit';
      S.flyers.push({ text: w, style, at: n0 + i, x0: B.binX(k), y0: B.bottom + B.slotH * 0.42, t: 0 });
      if (style === 'correct') S.marks.push({ B, k, t0: S.t });
      S.got = S.got || {}; S.got[p + ':' + i] = { w, k, want: b.goal.k };
    };
    B2.onLand = onLand(B2); B3.onLand = onLand(B3);

    S.at(T.draft1, toDraft);
    // LOW appears as the pull-back begins; MEDIUM and HIGH come in with their boards, and light as their passes start
    S.at(T.zoom1, () => { reveal(B2, T.zoom1Dur); S.jobs1 = plan(B1, B2, 1); S.anim(0.7, (k) => { lv.a[0] = k; }, ease.sine); lv.a[1] = 1; });
    S.at(T.drop1, () => light(1));
    S.at(T.zoom2, () => { lv.a[2] = 1; });
    S.at(T.drop2, () => light(2));
    ST.PROMPT.forEach((_, i) => S.at(T.drop1 + i * STEP, () => drop(S.jobs1[i])));
    S.at(T.draft2, toDraft);
    S.at(T.zoom2, () => { reveal(B3, T.zoom2Dur); S.jobs2 = plan(B2, B3, 2); });
    ST.PROMPT.forEach((_, i) => S.at(T.drop2 + i * STEP, () => drop(S.jobs2[i])));
    // the corrected answer read once more, left to right
    S.at(T.glow, () => ST.ANSWER.forEach((_, j) => S.later(j * 0.07, () => L.hl(n0 + j, 0.9))));
  },
  update(S) {
    H.work(S);
    const L = S.L;
    for (const tok of S.toks) {
      // the slot it left closes again once it is clear of the board (and of its lander, which reaches 1 below it)
      if (tok.from && !tok.pin && tok.y < tok.from.B.bottom - 1.5) { tok.from.B.openSlots(false, [tok.from.k]); tok.from = null; }
      // landed on its slot: once still, roll to the middle of it; stop glowing
      if (tok.goal && H.settleWhenStill(S, tok, tok.goal.B)) { const l0 = tok.lit || 0; S.anim(1.2, (k) => { tok.lit = l0 * (1 - k); }, ease.sine); }
    }
    // words flying up: the grey word they replace fades as they near it; on arrival the new word takes its place
    for (const f of S.flyers) {
      f.t += S.dt;
      const w = L.words[f.at]; if (!w) continue;
      if (f.t > FLY * 0.55 && w.a) w.a = 0;
      if (f.t >= FLY && !f.done) { f.done = true; L.text(f.at, f.text).style(f.at, f.style); w.a = 1; w.alpha = 1; w.k = 1; w.hl = 1; }
    }
    S.flyers = S.flyers.filter((f) => !f.done);
  },
  draw(S, R) {
    // a corrected word's slot glows green for a moment as its token lands
    for (const m of S.marks) {
      const a = clamp(1 - (S.t - m.t0 - 1.2) / 1.8); if (a <= 0) continue;
      const r = m.B.slotRect(m.k), ap = a * m.B.alpha;
      R.rect(r.x + 0.04, r.y, r.w - 0.08, r.h * 0.92, { fill: 'rgba(147,242,201,' + (0.16 * ap).toFixed(3) + ')' });
      R.line(r.x + 0.06, r.y + 0.03, r.x + r.w - 0.06, r.y + 0.03, { color: AF.COL.green, alpha: 0.9 * ap, width: 0.05, minPx: 1.5 });
    }
    // the flying words, from the slot up onto their place in the sentence (as the lens draws it)
    const L = S.L;
    for (const f of S.flyers) {
      const p = L.pos(f.at); if (!p) continue;
      const d = H.toDrawn(L, { x: p.left, y: p.baseline }), k = ease.io(clamp(f.t / FLY)), ts = L.size * d.g, st = AF.STYLE[f.style];
      const x = lerp(f.x0 - R.measure(f.text, 0.42) / 2, d.x, k) + Math.sin(k * Math.PI) * ts * 1.1, y = lerp(f.y0, d.y, k), size = lerp(0.42, ts, k);
      R.text(f.text, x, y, { size, color: st.color, glow: Math.max(st.glow, 0.6), alpha: clamp(f.t * 8) });
    }
  },
});
})();
