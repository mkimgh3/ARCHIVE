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
  H.mainBoard = (S, o = {}) => S.board(Object.assign({ x: 0, y: 0, slots: ST.SLOTS, field: AF.FIELD.trained }, o, ST.BOARD));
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
  // the orientation a lumpy token settles in on a flat floor (lowest centre of mass) and that height
  const RP = new WeakMap();
  H.floorH = (shape, th) => { const co = Math.cos(th), si = Math.sin(th), xs = shape.xs; let lo = 1e9; for (let j = 0; j < shape.N; j++) { const y = xs[2 * j] * si + xs[2 * j + 1] * co; if (y < lo) lo = y; } return -lo; };
  H.restPose = (shape) => {
    let r = RP.get(shape); if (r) return r;
    let best = 0, bh = 1e9;
    for (let i = 0; i < 144; i++) { const th = (i / 144) * TAU, h = H.floorH(shape, th); if (h < bh - 1e-6) { bh = h; best = th; } }
    r = { th: best, h: bh }; RP.set(shape, r); return r;
  };
  H.floorY = (B) => B.bottom + 0.02 * B.scale;
  // put a token at rest (pinned) in slot k of B, in its canonical pose
  H.placeRest = (S, tok, B, k) => {
    const P = H.restPose(tok.shape);
    Object.assign(tok, { x: B.binX(k), y: H.floorY(B) + P.h, th: P.th, vx: 0, vy: 0, w: 0, pin: true, path: null, assist: null, landed: { lander: B.lander, k, t: S.phys.time } });
    return tok;
  };
  H.restIn = (S, B, id, k, o = {}) => H.placeRest(S, S.token(Object.assign({ id, x: B.binX(k), y: B.bottom + 1, R: B.tokenR }, o)), B, k);
  // a landed token rolls (pinned, eased) to the canonical pose in the middle of its slot: tidy, and rebuildable
  H.settleTo = (S, tok, B, k, dur = 0.7) => {
    const P = H.restPose(tok.shape), x0 = tok.x, y0 = tok.y, th0 = tok.th, x1 = B.binX(k), fy = H.floorY(B);
    const want = th0 - (x1 - x0) / tok.shape.R, th1 = P.th + TAU * Math.round((want - P.th) / TAU);
    Object.assign(tok, { pin: true, path: null, assist: null, vx: 0, vy: 0, w: 0, settling: true });
    const yr0 = y0 - (fy + H.floorH(tok.shape, th0));   // height above resting at the start (eased away)
    return S.anim(dur, (q) => { tok.x = lerp(x0, x1, q); tok.th = lerp(th0, th1, q); tok.y = fy + H.floorH(tok.shape, tok.th) + yr0 * (1 - q); }, ease.io, () => { tok.settling = false; tok.settled = true; });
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
// which prompt token lands on which answer word (tool tokens: their gives land on their own word). Chosen so every
// planned fall on the trained field is found quickly (measured over all pairings)
const LAND = { 0: 'degrees', 1: 'It', 2: 'is', 3: '.', 4: 'outside', 7: 'and' };
const LAUNCH = { left: 1.8, right: 2.7 };   // speed the new token leaves the chute into the main board (tested 14/14 plans each)
const SPAWN_X = [-3.1, -1.7, -0.5, 0.7, 1.9, -2.3, 2.3, 3.2];   // fixed (never from text widths: plans must not depend on fonts)
const T = { fade: 0.3, cam1: 0.5, clear: 1.3, flip: 2.0, ask: 2.6, tools: 4.4, drops: 7.2, gap: 0.62, tool1: 10.5, tool2: 17.4, last: 18.6, glow: 0 };
const SEC = 36;
// rows of the main board: caught at the middle row, fed back between rows 13 and 14 (the lower half)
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
  return { P, L, len: L[L.length - 1], end: { x: pts[pts.length - 1].x, y: pts[pts.length - 1].y } };
}
function along(path, t) {
  const sL = clamp(t) * path.len, L = path.L, P = path.P;
  let lo = 0, hi = L.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m] <= sL) lo = m; else hi = m; }
  const u = (sL - L[lo]) / Math.max(1e-9, L[hi] - L[lo]);
  return { x: lerp(P[lo][0], P[hi][0], u), y: lerp(P[lo][1], P[hi][1], u) };
}
function makeTool(S, B, tool, j, o = {}) {
  const s = tool.side === 'left' ? -1 : 1, yC = rowY(B, 9.5), yR = rowY(B, 13.5);
  const TB = S.board(Object.assign({}, SIDE, { x: s * SIDE_X, y: 0 }));
  TB.setOffset(s * SIDE_X, yR + 0.85 + TB.H / 2);   // its floor 0.85 above the port it feeds
  const wall = s * (B.W / 2) + B.x, gx = s * (B.W / 2 + (SIDE_X - 2 - B.W / 2) * 0.47), top = TB.top + 0.85;
  // out: from the port in the wall at the middle row, up the gap between the boards, over, down into the tool's top
  const out = mkPath([{ x: wall, y: yC }, { x: gx, y: yC }, { x: gx, y: top }, { x: s * SIDE_X, y: top }, { x: s * SIDE_X, y: TB.top + 0.15 }]);
  // back: from the tool's floor down and in through the port between rows 13 and 14
  const back = mkPath([{ x: s * SIDE_X, y: TB.bottom - 0.02 }, { x: s * SIDE_X, y: yR + 0.3 }, { x: s * (SIDE_X - 1.9), y: yR + 0.04 }, { x: wall, y: yR }, { x: wall - s * 0.45, y: yR }], 3);
  return { tool, j, s, TB, yC, yR, wall, out, back, k: o.k ?? 1, a: o.a ?? 1, nameA: o.nameA ?? 1, glowOut: 0, glowBack: 0 };
}
// a tube along a cubic: two thin walls either side of the centre line (k: how much of it is drawn, from its start)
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
  // the ports: openings in the main board's wall where the chutes meet it
  for (const y of [t.yC, t.yR]) R.rect(t.wall - 0.05, y - 0.19, 0.1, 0.38, { fill: '#000' });
  const ppu = R.ppu, size = Math.max(0.5, 14 / ppu);
  R.text(t.tool.name, t.TB.x, t.TB.top + 1.6, { font: 'mono', size, align: 'center', color: TOOL_COL, alpha: a * t.nameA * 0.92, glow: 0.35 });
}
// the arm: a line out of the port with a gripper that closes round the token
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
    const E = prevEnd(S), B = (S.B = E.B), L = (S.L = H.lens(E.L));
    const lower = [E.B2, E.B3].filter(Boolean), old = (E.toks || []).filter((t) => t && t.alive);
    S.tools = []; S.catchers = []; S.toks = []; S.tags = [];
    const yC = rowY(B, 9.5);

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
    S.at(T.tools, () => {
      A.tools.forEach((tool, j) => {
        const t = makeTool(S, B, tool, j, { k: 0, a: 1, nameA: 0 }), x1 = t.TB.x, dx = t.s * 7, y = t.TB.y;
        t.TB.alpha = 0; t.TB.setOffset(x1 + dx, y);
        S.anim(1.7, (k) => { t.TB.setOffset(x1 + dx * (1 - k), y); t.TB.alpha = Math.min(1, k * 1.6); }, ease.out);
        S.later(1.3, () => S.anim(1.2, (k) => { t.k = k; }, ease.io));
        S.later(1.9, () => S.anim(0.8, (k) => { t.nameA = k; }, ease.sine));
        t.TB.onLand = (b) => { const c = S.catchers.find((q) => q.tok === b); if (c) S.later(0.35, () => transform(c)); };
        S.tools.push(t);
      });
      S.cam.to(wideView(S, L, B), 2.4, ease.io);
    });

    // ---- 3. the question's tokens drop ----
    // every planned fall on the main board is worked out now, from fixed release points, long before it is needed
    const th0 = A.prompt.map(() => S.rand(0, TAU));
    const jobs = {};
    for (const i in LAND) jobs[i] = B.plan({ kind: 1, tok: A.prompt[i].id, x: SPAWN_X[i], y: B.spawnY, th: th0[i], R: B.tokenR }, slotK(LAND[i]));
    // the caught ones are planned toward a slot on their tool's side, so they are well over that side half way down
    const decoy = { left: 'cold', right: 'open' };
    A.tools.forEach((tool) => tool.takes.forEach((i) => { jobs[i] = B.plan({ kind: 1, tok: A.prompt[i].id, x: SPAWN_X[i], y: B.spawnY, th: th0[i], R: B.tokenR }, slotK(decoy[tool.side])); }));
    S.jobs = jobs;
    const when = { 0: T.drops, 1: T.drops + T.gap, 2: T.drops + 2 * T.gap, 3: T.drops + 3 * T.gap, 4: T.drops + 4 * T.gap, 5: T.tool1, 6: T.tool2, 7: T.last };
    A.prompt.forEach((p, i) => S.at(when[i], () => {
      const tool = A.tools.find((q) => q.takes.includes(+i));
      const tok = H.wordToken(S, L, i, { R: B.tokenR, to: { x: SPAWN_X[i], y: B.spawnY }, th: th0[i], done: (tk) => { jobs[i].release(tk); tk.lit = 0.6; } });
      tok.wn = i;
      if (tool) S.catchers.push({ tok, tool, t: S.tools.find((q) => q.tool === tool), state: 'falling' });
      else { tok.ai = A.answer.indexOf(LAND[i]); S.toks.push(tok); }
    }));

    // ---- the catch: half way down an arm takes the token out to its tool ----
    S.catch = (c) => {
      const tok = c.tok, t = c.t, s = t.s; H.freeze(tok); c.state = 'arm'; tok.lit = 1;
      const xc = tok.x, y0 = tok.y, thA = tok.th, P3 = t.out.end, th1 = thA - s * 4.2;
      c.jobT = t.TB.plan({ kind: 1, tok: tok.tok, shape: tok.shape, x: P3.x, y: P3.y, th: th1, vx: 0, vy: -1.2, w: 0 }, 1);
      c.arm = { x: t.wall, y: t.yC, a: 0, grip: 1 };
      S.cam.to(sideView(S, L, B, s), 1.4, ease.io);
      S.anim(0.55, (k) => { c.arm.a = Math.min(1, k * 3); c.arm.x = lerp(t.wall, xc, k); c.arm.y = lerp(t.yC, y0, k); }, ease.out, () => {
        S.anim(0.25, (k) => { c.arm.grip = 1 - k; }, ease.io, () => {
          S.anim(0.85, (k) => { tok.x = lerp(xc, t.wall, k); tok.y = lerp(y0, t.yC, k); tok.th = thA - s * 0.8 * k; c.arm.x = tok.x; c.arm.y = tok.y; }, ease.io, () => {
            c.arm = null; c.state = 'out';
            const thB = tok.th;
            S.anim(1.8, (k) => { const p = along(t.out, k); tok.x = p.x; tok.y = p.y; tok.th = lerp(thB, th1, k); t.glowOut = Math.sin(Math.PI * k); }, ease.io, () => {
              t.glowOut = 0; c.state = 'tool'; c.jobT.release(tok);
            });
          });
        });
      });
    };
    // ---- at the tool's floor the token becomes a new token, which goes back down the chute into the lower half ----
    const transform = (c) => {
      const old = c.tok, t = c.t, s = t.s, g = t.tool.gives[0], word = wordOfTool(t.tool); H.freeze(old); c.state = 'make';
      old.lit = 1;
      S.anim(0.55, (k) => { old.morph = 1 - k; old.lit = 1 + 0.6 * k; old.idAlpha = 1 - k; }, ease.io, () => {
        const nt = S.token({ id: g.id, x: old.x, y: old.y, th: old.th, R: B.tokenR, pin: true, morph: 0, lit: 1.6, color: TOKEN_TINT, idAlpha: 0 });
        old.alive = false; c.tok = nt; nt.ai = A.answer.indexOf(word); nt.tool = true; nt.word = word; S.toks.push(nt);
        const st = { x: t.back.end.x, y: t.back.end.y, th: nt.th + s * 3.1, vx: -s * LAUNCH[t.tool.side], vy: -0.5 };
        c.jobB = B.plan({ kind: 1, tok: g.id, shape: nt.shape, x: st.x, y: st.y, th: st.th, vx: st.vx, vy: st.vy, w: 0 }, slotK(word));
        S.tags.push({ tok: nt, a: 0, t0: S.t });
        S.anim(0.65, (k) => { nt.morph = k; nt.idAlpha = k; nt.lit = 1.6 - 0.6 * k; }, ease.out, () => {
          S.later(0.4, () => {
            t.TB.openSlots(true, [1]); c.state = 'back';
            const thB = nt.th;
            S.anim(1.6, (k) => { const p = along(t.back, k); nt.x = p.x; nt.y = p.y; nt.th = lerp(thB, st.th, k); t.glowBack = Math.sin(Math.PI * k); }, (q) => q * q * (3 - 2 * q) * 0.6 + q * q * 0.4, () => {
              t.glowBack = 0; t.TB.openSlots(false, [1]); c.state = 'main';
              c.jobB.release(nt);
            });
          });
        });
      });
    };
    // camera: after the first tool, over to the second; after the second, back to the wide view
    S.after = (c) => {
      const other = S.catchers.find((q) => q !== c && q.state !== 'done' && q.state !== 'main');
      if (!other) S.later(0.6, () => S.cam.to(wideView(S, L, B), 2.2, ease.io));
    };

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
    const B = S.B, yC = rowY(B, 9.5);
    for (const c of S.catchers) if (c.state === 'falling' && !c.tok.pin && c.tok.y < yC && c.t) S.catch(c);
    // landed on its slot in the main board: roll to the middle of it and rest
    for (const tok of S.toks) {
      if (!tok.alive || tok.settled || tok.settling || tok.path || tok.pin || !tok.landed || tok.landed.lander !== B.lander) continue;
      tok.sT = (tok.sT || 0) + S.dt;
      if ((tok.sT > 0.3 && Math.hypot(tok.vx, tok.vy) < 0.8) || tok.sT > 1.1) {
        H.settleTo(S, tok, B, tok.landed.k);
        const l0 = tok.lit || 0; S.anim(1.2, (k) => { tok.lit = l0 * (1 - k); }, ease.sine);
      }
    }
    for (const g of S.tags) g.a = g.tok.settled ? Math.max(0, g.a - S.dt * 0.8) : Math.min(1, g.a + S.dt * 3);
  },
  draw(S, R) {
    for (const t of S.tools) drawTool(S, R, t);
    for (const c of S.catchers) {
      drawArm(R, c);
      if ((c.state === 'out' || c.state === 'back') && c.tok) R.token(c.tok);   // over the port openings
    }
    for (const g of S.tags) {
      if (g.a <= 0.01 || !g.tok.alive) continue;
      const size = Math.max(0.36, 13 / R.ppu), r = g.tok.shape.R;
      R.text(g.tok.word, g.tok.x + r + 0.12, g.tok.y + r + 0.06, { font: 'mono', size, color: TOOL_COL, alpha: g.a, glow: 0.4 });
    }
  },
});
})();
