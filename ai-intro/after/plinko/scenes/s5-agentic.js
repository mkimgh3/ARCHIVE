// s5 agentic: the model calls tools mid-thought. From s4's end the lower boards fall away and the camera returns to
// board 1; a new question is written ("what's the weather today?") and the slots flip to a new vocabulary. Two small
// boards slide in at the sides (WEB SEARCH, WEATHER API), linked to the main board by glowing chutes. The question's
// tokens drop; two of them are caught half way down by an arm, carried up to a side board, fall through it, come out
// as new tokens ("4", " snowing") and are fed back into the lower half of the main board. The answer is written after
// the question; the words that came from the tools in cyan.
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
    if (W && W.x === B.x && W.y === B.y) return W;
    const ix = S.boards.indexOf(B), P = new AF.Phys({ seed: U.hash(S.seed, 's45plan', ix) });
    const o = Object.assign({}, B.o, { x: B.x, y: B.y, field: null }); delete o.below; delete o.top;
    const C = new AF.Board(P, o);
    if (B._s45div) H.edgeDividers(C);
    const map = new Map(); C._cols.forEach((c, i) => map.set(c, B._cols[i]));
    P.index();
    W = { P, C, map, side: new Set(C.walls), act: [], steps: 0, x: B.x, y: B.y, prand: U.rng(U.hash(S.seed, 's45prand', ix)) };
    M.set(B, W);
    return W;
  };
  const setA = (c, a) => { c.a = a; c._a = a; c.co = Math.cos(a); c.si = Math.sin(a); };
  const syncRest = (W, B) => {
    for (const c of W.act) c._ka = 0; W.act.length = 0;
    B.flaps.forEach((f, i) => { const c = W.C.flaps[i].c; Object.assign(c, { rest: f.c.rest, base: f.c.rest, w: 0, hinged: f.c.hinged, K: f.c.K, C: f.c.C, I: f.c.I }); setA(c, f.c.rest); });
    // the endless field's outer flaps and filler slots as they are now (B.setExt may have taken them out)
    let ch = false;
    B._cols.forEach((c, i) => { const d = W.C._cols[i]; if (d.on !== c.on) { d.on = c.on; ch = true; } });
    (B.extLanders || []).forEach((l, i) => { W.C.extLanders[i].on = l.on; });
    if (ch) W.P.index();
  };
  const snapW = (W) => { const s = []; for (const c of W.act) s.push(c, c.a, c.w); return s; };
  const restoreW = (W, s) => {
    for (const c of W.act) { setA(c, c.rest); c.w = 0; c._ka = 0; }
    W.act.length = 0;
    for (let i = 0; i < s.length; i += 3) { const c = s[i]; setA(c, s[i + 1]); c.w = s[i + 2]; c._ka = 1; W.act.push(c); }
  };
  function stepW(W, b, h) {
    const A = W.act, TILT = AF.TILT; let n = 0;
    for (let i = 0; i < A.length; i++) {
      const c = A[i];
      c.w += (-c.K * (c.a - c.rest) - c.C * c.w) * h; let a = c.a + c.w * h;
      if (a > TILT) { a = TILT; if (c.w > 0) c.w *= -0.3; } else if (a < -TILT) { a = -TILT; if (c.w < 0) c.w *= -0.3; }
      if (Math.abs(c.w) < 1e-4 && Math.abs(a - c.rest) < 1e-4) { setA(c, c.rest); c.w = 0; c._ka = 0; } else { setA(c, a); A[n++] = c; }
    }
    A.length = n;
    W.P._eLow = Math.max(W.P.eLow, 1.6 * W.P.G * h);
    b.hits.length = 0; b.spins.length = 0;
    W.P.move(b, h, NOZ);
    for (let i = 0; i < b.spins.length; i += 2) { const c = b.spins[i]; if (c.hinged) { c.w += b.spins[i + 1]; if (!c._ka) { c._ka = 1; A.push(c); } } }
    W.steps++;
  }
  function runW(W, b, y1, maxN, h) {
    const xy = [], evs = [];
    for (let i = 1; i <= maxN; i++) {
      stepW(W, b, h);
      for (let j = 0; j < b.hits.length; j += 3) if (W.side.has(b.hits[j]) && b.y > W.C.slotTop) return null;   // an invisible side
      xy.push(b.x, b.y, b.th);
      for (let j = 0; j < b.hits.length; j += 3) evs.push({ i, c: W.map.get(b.hits[j]), vn: b.hits[j + 1], rn: b.hits[j + 2], dw: 0 });
      for (let j = 0; j < b.spins.length; j += 2) evs.push({ i, c: W.map.get(b.spins[j]), vn: 0, rn: 0, dw: b.spins[j + 1] });
      const hit = W.P.landed(b);
      if (hit) return { b, xy, evs, hit };
      if (b.y < y1) return { b, xy, evs, hit: null };
      if (b.y < W.P.killY) return null;
    }
    return null;
  }
  function* planGen(W, st, k, o) {
    const C = W.C, h = 0.006, cut = o.cut ?? 4 * C.DY, KC = o.k ?? 6, KF = o.kf ?? 14, yL = C.fieldBottom, maxN = Math.ceil((o.maxT ?? 7) / h), slow = o.slow ?? 0.12, tx = C.binX(k);
    let budget = o.budget;
    const x0 = st.x, y0 = st.y, aim = (y) => (y <= yL ? tx : tx + (x0 - tx) * Math.pow(clamp((y - yL) / Math.max(1e-6, y0 - yL)), 1.3));
    function* go(s, sn) {
      const fin = s.y - cut < yL + 0.5, cands = [];
      for (let t = 0, n = fin ? KF : KC; t < n && budget > 0; t++) {
        budget--;
        restoreW(W, sn);
        const b = { ...s, hits: [], spins: [], rng: U.rng((W.prand() * 4294967296) >>> 0) };
        const r = runW(W, b, fin ? -1e9 : s.y - cut, maxN, h);
        yield;
        if (!r) continue;
        if (r.hit) { if (r.hit[0] === W.C.lander && r.hit[1] === k) return [r]; continue; }   // core slot k (not a filler slot)
        if (!fin) cands.push({ r, sn: snapW(W), d: Math.abs(r.b.x - aim(r.b.y)) + slow * (r.xy.length / 3) * h });
      }
      cands.sort((p, q) => p.d - q.d);
      for (const c of cands.slice(0, 4)) { if (budget <= 0) break; const rest = yield* go(c.r.b, c.sn); if (rest) return [c.r, ...rest]; }
      return null;
    }
    const s0 = { ...st, st: 0, sg: o.sg, leanMax: o.leanMax, sy: 99, tx, path: null, landed: null, pin: false, assist: null, alive: true, _p: new Float32Array(2 * st.shape.N) };
    const segs = yield* go(s0, []);
    if (!segs) return null;
    const xy = [st.x, st.y, st.th], evs = [];
    for (const g of segs) { const base = xy.length / 3 - 1; for (const e of g.evs) evs.push({ ...e, i: e.i + base }); for (const v of g.xy) xy.push(v); }
    const end = segs[segs.length - 1].b;
    return { xy: new Float32Array(xy), n: xy.length / 3, stride: 3, h, evs, ev: 0, k, end: { vx: end.vx, vy: end.vy, w: end.w || 0 } };
  }
  const launch = (j) => {
    const b = j.body; if (!b || !b.alive || j.released) return;
    j.released = true;
    if (j.eng) j.eng.release(b);
    else { const P = j.path; P.ev = 0; Object.assign(b, { pin: false, landed: null, assist: null, x: P.xy[0], y: P.xy[1], th: P.xy[2], vx: j.st.vx || 0, vy: j.st.vy || 0, path: P, pt: 0 }); }
    if (j.o.onRelease) j.o.onRelease(b, j);
  };
  H.plan = (S, B, src, k, o = {}) => {
    const W = H.world(S, B);
    const job = { k, B, W, o, src, st: B.state(src), ready: false, failed: false, path: null, body: null, released: false, tries: 0, gen: null };
    job.release = (body) => { job.body = body || job.body; if (job.body) job.body.pin = true; if (job.ready) launch(job); return job; };
    (S._s45j || (S._s45j = [])).push(job);
    return job;
  };
  // planner work for this step: private physics steps in proportion to the step's length (keeps pace at any frame rate)
  H.work = (S, base = 2600) => {
    const Q = S._s45j; if (!Q || !Q.length) return;
    const budget = Math.round(base * Math.min(4, Math.max(0.25, (S.dt || 1 / 60) * 60)));
    let used = 0;
    while (Q.length && used < budget) {
      const j = Q[0], W = j.W;
      if (!j.gen) { if (!j.tries) syncRest(W, j.B); j.gen = planGen(W, j.st, j.k, Object.assign({}, TRIES[j.tries++], j.o)); }
      const s0 = W.steps, r = j.gen.next(); used += W.steps - s0 + 1;
      if (!r.done) continue;
      j.gen = null;
      if (r.value) { j.path = r.value; j.ready = true; Q.shift(); if (j.body) launch(j); }
      else if (j.tries >= TRIES.length) {   // all tries failed (rare): the engine's planner and its fallback steering
        Q.shift(); j.failed = true; j.ready = true; j.eng = j.B.plan(j.src, j.k);
        if (j.body) launch(j);
      }
    }
  };
  // the index where a planned run first drops below y, and the run's speed per index (for timing an interception)
  H.pathCross = (path, y) => { for (let i = 0; i < path.n; i++) if (path.xy[3 * i + 1] < y) return i; return -1; };
  return H;
})();
const H = AF.S45, { clamp, lerp, ease, TAU } = U;

// ===== copy and styles s5 adds (story.js has the words; this is only how tool words look) =====
const TOOL_COL = '#7fd8ff';                                   // tool-sourced words, tool tokens, chutes (green stays for corrections)
AF.STYLE.tool = AF.STYLE.tool || { color: TOOL_COL, glow: 0.55 };
const TOKEN_TINT = '#a9e6ff';

// ===== layout =====
const A = ST.AGENT;
const SIDE_X = 7.9;                     // side boards' centres (±)
const FUNNEL = (u) => (u >= 0 ? 1 : -1) * (0.5 + 0.06 * Math.abs(u));   // every flap leans toward the middle
const SIDE = { scale: 0.4, cols: 6, rows: 4, slots: 3, topPad: 1.2, slotH: 1.4, flapLen: 0.22, tokenK: 0.25, field: FUNNEL, labels: false, tension: 0.55 };
// which prompt token lands on which answer word (tool tokens: their gives land on their own word)
const LAND = { 0: 'degrees', 1: 'It', 2: 'is', 3: '.', 4: 'outside', 7: 'and' };
const SPAWN_X = [-3.1, -1.7, -0.5, 0.7, 1.9, -2.3, 2.3, 3.2];   // fixed (never from text widths: plans must not depend on fonts)
const LAUNCH = 1.2;                     // speed (physics units) a new token leaves the chute into the main board
const DROP_IN = 1.0;                    // speed it leaves the out chute into its tool
const PULL_V = 3.2;                     // speed (world units/s) the arm hands the token to the out chute
const ARM = 0.5;                        // the arm sets off this long before the token reaches it
const T = { fade: 0.3, cam1: 0.5, clear: 1.3, flip: 2.0, ask: 2.6, tools: 4.4, drops: 7.2, gap: 0.62, tool1: 10.4, tool2: 17.4, last: 18.4 };
const SEC = 31.5;
// rows of the main board: caught at the middle row, fed back between rows 11 and 12 (the lower half)
const rowY = (B, r) => B.fieldTop - r * B.DY;

// ---- the tool apparatus: a side board, its chutes (out: up from the main board's middle; back: down into its
// lower half) and its name. Built the same way by the scene and by AF.ends.s5. ----
// a chute's centre line: a polyline with rounded corners (Chaikin), walked by arc length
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
function makeTool(S, B, tool, j, o = {}) {
  const s = tool.side === 'left' ? -1 : 1, yC = rowY(B, 9.5), yR = rowY(B, 11.5);
  const TB = S.board(Object.assign({}, SIDE, { x: s * SIDE_X, y: 0 }));
  TB.setOffset(s * SIDE_X, yR + 0.85 + TB.H / 2);   // its floor 0.85 above the port it feeds
  const wall = s * (B.W / 2) + B.x, gx = s * (B.W / 2 + (SIDE_X - 2 - B.W / 2) * 0.47), top = TB.top + 0.85;
  // out: from the main board's edge at the middle row, up the gap between the boards, over, down into the tool's top
  const out = mkPath([{ x: wall, y: yC }, { x: gx, y: yC }, { x: gx, y: top }, { x: s * SIDE_X, y: top }, { x: s * SIDE_X, y: TB.top + 0.15 }]);
  // back: from the tool's floor down and in at the edge between rows 11 and 12
  const backPts = [{ x: s * SIDE_X, y: TB.bottom - 0.02 }, { x: s * SIDE_X, y: yR + 0.3 }, { x: s * (SIDE_X - 1.9), y: yR + 0.04 }, { x: wall, y: yR }, { x: wall - s * 0.45, y: yR }];
  const back = mkPath(backPts, 3);
  return { tool, j, s, TB, yC, yR, wall, out, back, backPts, k: o.k ?? 1, a: o.a ?? 1, nameA: o.nameA ?? 1, glowOut: 0, glowBack: 0 };
}
// a chute: two thin walls either side of its centre line and a faint glow between (k: how much of it is drawn)
function tube(R, path, k, alpha, hot, rev) {
  if (k <= 0.001 || alpha <= 0.003) return;
  const n = 40, Lw = [], Rw = [], C = [], hw = 0.2;
  for (let i = 0; i <= n; i++) {
    const t = rev ? 1 - (i / n) * k : (i / n) * k, p = along(path, t), q = along(path, Math.min(1, t + 0.004)), r0 = along(path, Math.max(0, t - 0.004));
    let dx = q.x - r0.x, dy = q.y - r0.y; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    Lw.push([p.x - dy * hw, p.y + dx * hw]); Rw.push([p.x + dy * hw, p.y - dx * hw]); C.push([p.x, p.y]);
  }
  R.path(C, { color: TOOL_COL, width: 0.36, alpha: alpha * (0.06 + 0.1 * hot) });
  R.path(Lw, { color: TOOL_COL, width: 0.03, minPx: 1, alpha: alpha * (0.45 + 0.4 * hot) });
  R.path(Rw, { color: TOOL_COL, width: 0.03, minPx: 1, alpha: alpha * (0.45 + 0.4 * hot) });
}
function drawTool(S, R, t) {
  const a = t.a * t.TB.alpha; if (a <= 0.003) return;
  tube(R, t.out, t.k, a, t.glowOut);
  tube(R, t.back, t.k, a, t.glowBack, true);
  const size = Math.max(0.5, 14 / R.ppu);
  R.text(t.tool.name, t.TB.x, t.TB.top + 1.6, { font: 'mono', size, align: 'center', color: TOOL_COL, alpha: a * t.nameA * 0.92, glow: 0.35 });
}
// the arm: a line out of the chute's mouth with a gripper that closes round the token
function drawArm(R, c) {
  const A0 = c.arm; if (!A0 || A0.a <= 0.01) return;
  const px = c.t.wall, py = c.t.yC, tx = A0.x, ty = A0.y;
  let dx = tx - px, dy = ty - py; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
  const nx = -dy, ny = dx, g = 0.24, bx = tx - dx * 0.21, by = ty - dy * 0.21, f = 0.3 * A0.grip + 0.12;
  const o = { color: TOOL_COL, width: 0.05, minPx: 1.5, alpha: A0.a };
  R.line(px, py, bx, by, o);
  R.path([[bx + nx * g + dx * f, by + ny * g + dy * f], [bx + nx * g, by + ny * g], [bx - nx * g, by - ny * g], [bx - nx * g + dx * f, by - ny * g + dy * f]], o);
}
const wordOfTool = (tool) => tool.gives[0].t.trim();
const wideView = (S, L, B) => H.fitView(S, L, B.bottom, { w: 2 * (SIDE_X + 2) + 1.4 });
// on a narrow screen, frame one side board and half the main board (on a wide one this is the wide view)
function sideView(S, L, B, s) {
  const W = wideView(S, L, B), w = 13.6, asp = S.R.W / S.R.H, vw = Math.max(W.h * asp, w);
  return { x: s * Math.max(0, SIDE_X + 2.45 - vw / 2), y: W.y, w, h: W.h };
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
const slotK = (w) => A.slots.indexOf(w);

AF.ends.s5 = (S) => {
  const B = H.mainBoard(S, { slots: A.slots }), L = H.lens(H.stdLine(S, B));
  H.setExt(B, false); B.extAlpha = 0;   // the tools stand where the main board's endless field was
  L.set(A.prompt, 'normal', { instant: true });
  const n0 = L.count; L.add(A.answer, { style: 'lit', stagger: 0 }); L.snap();
  const tools = A.tools.map((tool, j) => makeTool(S, B, tool, j));
  for (const t of tools) L.style(n0 + A.answer.indexOf(wordOfTool(t.tool)), 'tool');
  const toks = [];
  for (const i in LAND) toks.push(H.restIn(S, B, A.prompt[i].id, slotK(LAND[i])));
  for (const t of tools) { const g = t.tool.gives[0]; toks.push(H.restIn(S, B, g.id, slotK(g.t.trim()), { color: TOKEN_TINT })); }
  toks.forEach((t) => { t.settled = true; });
  S.cam.set(wideView(S, L, B));
  return { B, L, toks, tools: tools.map((t) => t.TB), apparatus: tools, draw: (S2, R) => tools.forEach((t) => drawTool(S2, R, t)) };
};

AF.scene({
  id: 's5', title: 'Agents', sec: SEC, order: 5,
  enter(S) {
    const E = prevEnd(S), B = (S.B = H.edgeDividers(E.B)), L = (S.L = H.lens(E.L));
    const lower = [E.B2, E.B3].filter(Boolean), old = (E.toks || []).filter((t) => t && t.alive);
    S.tools = []; S.catchers = []; S.toks = []; S.tags = [];
    // the main board's endless field leaves the physics now (it is still drawn) and fades out as the tools arrive in
    // its place, so every fall is planned on the board as it will be when it happens
    H.setExt(B, false);

    // ---- 1. the lower boards fall away, back to board 1, a new question, a new vocabulary ----
    S.at(T.fade, () => {
      const y0 = lower.map((b) => b.y), ty0 = old.map((t) => t.y);
      S.anim(1.6, (k) => {
        lower.forEach((b, i) => { b.alpha = 1 - k; b.labelAlpha = 1 - k; b.setOffset(b.x, y0[i] - 2.4 * k * k); });
        old.forEach((t, i) => { t.y = ty0[i] - 2.4 * k * k; t.alpha = 1 - k; });
      }, ease.sine, () => { lower.forEach((b) => b.remove()); old.forEach((t) => { t.alive = false; }); });
    });
    S.at(T.fade + 0.1, () => S.anim(0.8, (k) => { L.alpha = 1 - k; }, ease.sine));
    S.at(T.cam1, () => S.cam.to(H.stdView(B), 3.0, ease.io));
    S.at(T.clear, () => { L.set([]); L.alpha = 1; });
    S.at(T.flip, () => B.setLabels(A.slots, { stagger: 0.05 }));
    S.at(T.ask, () => {
      L.add(A.prompt, { stagger: 0.1 });
      S.n0 = L.count; L.add(A.answer, { hidden: true, style: 'lit' });
    });

    // ---- 2. the tools slide in at the sides, chutes draw on, the camera widens ----
    S.at(T.tools - 0.5, () => S.anim(1.3, (k) => { B.extAlpha = 1 - k; }, ease.sine));   // the endless field makes way
    S.at(T.tools, () => {
      A.tools.forEach((tool, j) => {
        const t = makeTool(S, B, tool, j, { k: 0, a: 1, nameA: 0 }), x1 = t.TB.x, dx = t.s * 7, y = t.TB.y;
        t.TB.alpha = 0; t.TB.setOffset(x1 + dx, y);
        S.anim(1.7, (k) => { t.TB.setOffset(x1 + dx * (1 - k), y); t.TB.alpha = Math.min(1, k * 1.6); }, ease.out);
        S.later(1.3, () => S.anim(1.2, (k) => { t.k = k; }, ease.io));
        S.later(1.9, () => S.anim(0.8, (k) => { t.nameA = k; }, ease.sine));
        t.TB.onLand = (b, k) => { const c = S.catchers.find((q) => q.tok === b); if (c && c.state === 'tool') through(c, k); };
        S.tools.push(t);
      });
      S.cam.to(wideView(S, L, B), 2.4, ease.io);
    });

    // ---- 3. the question's tokens drop ----
    // every planned fall on the main board is worked out now, from fixed release points, long before it is needed
    const th0 = A.prompt.map(() => S.rand(0, TAU));
    const jobs = (S.jobs = {});
    for (const i in LAND) jobs[i] = H.plan(S, B, { kind: 1, tok: A.prompt[i].id, x: SPAWN_X[i], y: B.spawnY, th: th0[i], R: B.tokenR }, slotK(LAND[i]));
    // the caught ones are planned toward a slot on their tool's side, so they are well over that side half way down
    const decoy = { left: 'cold', right: 'open' };
    A.tools.forEach((tool) => tool.takes.forEach((i) => { jobs[i] = H.plan(S, B, { kind: 1, tok: A.prompt[i].id, x: SPAWN_X[i], y: B.spawnY, th: th0[i], R: B.tokenR }, slotK(decoy[tool.side])); }));
    const when = { 0: T.drops, 1: T.drops + T.gap, 2: T.drops + 2 * T.gap, 3: T.drops + 3 * T.gap, 4: T.drops + 4 * T.gap, 5: T.tool1, 6: T.tool2, 7: T.last };
    A.prompt.forEach((p, i) => S.at(when[i], () => {
      const tool = A.tools.find((q) => q.takes.includes(+i));
      const tok = H.wordToken(S, L, i, { R: B.tokenR, to: { x: SPAWN_X[i], y: B.spawnY }, th: th0[i], done: (tk) => { jobs[i].release(tk); tk.lit = 0.6; } });
      tok.wn = i;
      if (!tool) { tok.ai = A.answer.indexOf(LAND[i]); S.toks.push(tok); return; }
      // a tool's token: its fall through the tool and the new token's fall back into the main board are planned now
      const t = S.tools.find((q) => q.tool === tool), g = tool.gives[0], word = wordOfTool(tool);
      const c = { tok, tool, t, state: 'falling', thT: th0[i] - t.s * 2.1, thB: th0[i] + t.s * 1.3 };
      c.jobT = H.plan(S, t.TB, { kind: 1, tok: tok.tok, shape: tok.shape, x: t.out.end.x, y: t.out.end.y, th: c.thT, vx: 0, vy: -DROP_IN, w: 0 }, 1);
      c.jobB = H.plan(S, B, { kind: 1, tok: g.id, x: t.back.end.x, y: t.back.end.y, th: c.thB, vx: -t.s * LAUNCH, vy: 0, w: 0, R: B.tokenR }, slotK(word));
      S.catchers.push(c);
    }));

    // ---- the catch: an arm reaches out of the chute's mouth so as to meet the token as it reaches the middle row,
    // grips it, and pulls it into the chute ----
    const yC = rowY(B, 9.5), spd = () => S.phys.speed;
    S.reach = (c, x, y, dur) => {
      const t = c.t; c.arm = { x: t.wall, y: t.yC, a: 0, grip: 1 };
      S.cam.to(sideView(S, L, B, t.s), 1.4, ease.io);
      S.anim(Math.max(0.05, dur), (k) => { c.arm.a = Math.min(1, k * 3); c.arm.x = lerp(t.wall, x, k); c.arm.y = lerp(t.yC, y, k); }, ease.out);
    };
    S.grab = (c) => {
      const tok = c.tok, t = c.t, s = t.s; H.freeze(tok); c.state = 'arm'; tok.lit = 1;
      if (!c.arm) S.reach(c, tok.x, tok.y, 0.3);
      const xc = tok.x, y0 = tok.y, thA = tok.th, len = Math.hypot(t.wall - xc, t.yC - y0), sD = H.hermite(len, 0.85, 0, PULL_V);
      S.later(c.arm.a < 1 ? 0.3 : 0, () => {
        c.arm.x = xc; c.arm.y = y0;
        S.anim(0.18, (k) => { c.arm.grip = 1 - k; }, ease.io, () => {
          // pulled out, lifted a little off the board (drawn a touch bigger) so it passes over the flaps
          S.anim(0.85, (k) => { const u = sD(k) / Math.max(1e-6, len); tok.x = lerp(xc, t.wall, u); tok.y = lerp(y0, t.yC, u); tok.th = thA - s * 0.9 * u; tok.scale = 1 + 0.18 * Math.sin(Math.PI * Math.min(1, k * 1.25)); c.arm.x = tok.x; c.arm.y = tok.y; }, ease.lin, () => {
            c.arm = null; c.state = 'out'; tok.scale = 1;
            // up the chute, into the top of the tool, arriving at the speed its planned fall starts with
            const thB = tok.th, th1 = c.thT + TAU * Math.round((thB - s * 4 - c.thT) / TAU), sO = H.hermite(t.out.len, 1.5, PULL_V, DROP_IN * spd());
            S.anim(1.5, (k) => { const p = along(t.out, sO(k) / t.out.len); tok.x = p.x; tok.y = p.y; tok.th = lerp(thB, th1, k); t.glowOut = Math.sin(Math.PI * k); }, ease.lin, () => {
              t.glowOut = 0; c.state = 'tool'; c.jobT.release(tok);
            });
          });
        });
      });
    };
    // ---- through the tool: the token drops through its floor into the back chute and comes out a new token on the
    // way down, no stop; it enters the main board's lower half at the speed its planned fall starts with ----
    const through = (c, kSlot) => {
      const old = c.tok, t = c.t, s = t.s, g = t.tool.gives[0], word = wordOfTool(t.tool);
      const v0 = Math.hypot(old.vx, old.vy) * spd();
      H.freeze(old); c.state = 'make'; old.lit = 1.2;
      t.TB.openSlots(true, [kSlot]);
      const path = mkPath([{ x: old.x, y: old.y }, ...t.backPts], 3), D = 1.75, sB = H.hermite(path.len, D, v0, LAUNCH * spd());
      const fy = (t.TB.bottom - old.y) / (t.backPts[t.backPts.length - 1].y - old.y);   // ≈ where it passes the floor
      const thA = old.th, th2 = c.thB + TAU * Math.round((thA + s * 5 - c.thB) / TAU);
      let nt = null;
      S.anim(D, (k) => {
        const q = sB(k) / path.len, p = along(path, q), th = lerp(thA, th2, k);
        const kSwap = clamp(fy * 0.9, 0.08, 0.3);
        if (!nt && k >= kSwap) {
          nt = S.token({ id: g.id, x: p.x, y: p.y, th, R: B.tokenR, pin: true, morph: 0, lit: 1.6, color: TOKEN_TINT, idAlpha: 0 });
          old.alive = false; c.tok = nt; nt.ai = A.answer.indexOf(word); nt.tool = true; nt.word = word; S.toks.push(nt);
          S.tags.push({ tok: nt, a: 0 });
          t.TB.openSlots(false, [kSlot]);
        }
        if (!nt) { old.x = p.x; old.y = p.y; old.th = th; old.morph = 1 - U.smooth(k / kSwap); old.lit = 1.2 + 0.6 * k / kSwap; }
        else { nt.x = p.x; nt.y = p.y; nt.th = th; nt.morph = U.smooth((k - kSwap) / 0.25); nt.lit = 1.6 - 0.8 * U.smooth((k - kSwap) / 0.5); }
        t.glowBack = Math.sin(Math.PI * k);
      }, ease.lin, () => { t.glowBack = 0; c.state = 'main'; nt.morph = 1; c.jobB.release(nt); });
    };
    // camera: after the first tool, over to the second; after the second, back to the wide view
    S.after = (c) => {
      const other = S.catchers.find((q) => q !== c && q.state !== 'done' && q.state !== 'main');
      if (!other) S.later(0.6, () => S.cam.to(wideView(S, L, B), 2.2, ease.io));
    };
    S.yC = yC;

    // ---- 4. the answer is written after the question in sentence order; tool words in cyan ----
    B.onLand = (b, k) => {
      if (b.kind !== 1 || b.ai === undefined || b.ai < 0) return;
      const at = S.n0 + b.ai, from = H.toNative(L, { x: B.binX(k), y: B.bottom + B.slotH * 0.55 });
      L.reveal(at, { from, style: b.tool ? 'tool' : 'lit', flyDur: 1.1 });
      S.got = S.got || {}; S.got[b.ai] = { w: B.labels[k].t, k, want: slotK(A.answer[b.ai]) };
      const c = S.catchers.find((q) => q.tok === b); if (c) { c.state = 'done'; S.after(c); }
      if (Object.keys(S.got).length === A.answer.length) {   // the whole answer is in: read it once more
        S.doneT = S.t;
        S.later(2.0, () => A.answer.forEach((_, j) => S.later(j * 0.08, () => L.hl(S.n0 + j, 0.9))));
      }
    };
  },
  update(S) {
    H.work(S);
    const B = S.B, yC = S.yC, sp = S.phys.speed;
    for (const c of S.catchers) {
      if (c.state !== 'falling' || !c.t) continue;
      const tok = c.tok, P = tok.path;
      if (P && P.stride === 3) {
        // intercept: the arm leaves so as to arrive where the run crosses the middle row, just as the token does
        if (c.ic === undefined) c.ic = H.pathCross(P, yC);
        if (c.ic > 0) {
          const left = (c.ic * P.h - tok.pt) / sp;
          if (!c.arm && left <= ARM) S.reach(c, P.xy[3 * c.ic], P.xy[3 * c.ic + 1], left);
          if (left <= 0) S.grab(c);
          continue;
        }
      }
      if (!tok.pin && tok.y < yC) S.grab(c);   // no run to read (fallback steering): catch it as it passes
    }
    for (const tok of S.toks) if (H.settleWhenStill(S, tok, B)) { const l0 = tok.lit || 0; S.anim(1.2, (k) => { tok.lit = l0 * (1 - k); }, ease.sine); }
    for (const g of S.tags) g.a = g.tok.settled ? Math.max(0, g.a - S.dt * 0.8) : Math.min(1, g.a + S.dt * 3);
  },
  draw(S, R) {
    for (const t of S.tools) drawTool(S, R, t);
    for (const c of S.catchers) drawArm(R, c);
    for (const g of S.tags) {
      if (g.a <= 0.01 || !g.tok.alive) continue;
      const size = Math.max(0.36, 13 / R.ppu), r = g.tok.shape.R;
      R.text(g.tok.word, g.tok.x + r + 0.12, g.tok.y + r + 0.06, { font: 'mono', size, color: TOOL_COL, alpha: g.a, glow: 0.4 });
    }
  },
});
})();
