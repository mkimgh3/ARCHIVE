// s4 reasoning: the model re-reads its own draft. From s3's end (one trained board, the answer in its slots) the
// camera pulls back to show a second board below the first; the answer turns grey (a draft); the slot floors open and
// the same tokens fall again, through the second board, onto a corrected sentence written lit after the draft, the
// changed word in green ("predicts"). Pull back again: a third board, another pass ("patterns").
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
const H = AF.S45, { clamp, lerp, ease } = U;

// ===== s4 =====
const GAP = 1.2;                                           // between stacked boards
// each look has its own trained field: smooth noise like board 1's, but firm (every flap tilted at least ~0.38), so
// the big lumpy tokens never wedge between two flat flaps and every planned fall is found quickly (tested 16/16)
const firm = (f, m) => (u, v) => { const a = f(u, v); return Math.sign(a || 1) * (m + Math.abs(a) * (1 - m)); };
const FIELDS = [AF.FIELD.trained, firm(AF.FIELD.noise(4041), 0.38), firm(AF.FIELD.noise(5041), 0.38)];
const STEP = 0.95;                                         // seconds between one slot opening and the next
const T = { draft1: 0.9, zoom1: 1.7, zoom1Dur: 3.9, drop1: 6.1, draft2: 18.0, zoom2: 18.7, zoom2Dur: 4.3, drop2: 23.6, glow: 33.9 };
const SEC = 39.5;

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
const lower = (S, above, field) => { const B = S.board(Object.assign({ below: above, gap: GAP, slots: ST.SLOTS, field }, ST.BOARD)); return B; };
// the line: prompt, then each pass after it (earlier passes grey, the last lit, changed words green)
function writeLine(L, upto) {
  L.set(ST.PROMPT, 'normal', { instant: true });
  for (let p = 0; p <= upto; p++) {
    const n = L.count; L.add(ST.PASSES[p], { style: p < upto ? 'draft' : 'lit', stagger: 0 });
    if (p === upto && p > 0) ST.PASSES[p].forEach((w, i) => { if (w !== ST.PASSES[p - 1][i]) L.style(n + i, 'correct'); });
  }
  L.snap();
}

AF.ends.s4 = (S) => {
  const B1 = H.mainBoard(S, { field: FIELDS[0] }), B2 = lower(S, B1, FIELDS[1]), B3 = lower(S, B2, FIELDS[2]);
  const L = H.lens(H.stdLine(S, B1));
  writeLine(L, 2);
  const toks = ST.PROMPT.map((p, i) => H.restIn(S, B3, p.id, B3.slotOf(ST.PASSES[2][i])));
  toks.forEach((t, i) => { t.wn = i; t.settled = true; });
  S.cam.set(H.fitView(S, L, B3.bottom));
  return { B: B1, B1, B2, B3, L, toks, boards: [B1, B2, B3] };
};

AF.scene({
  id: 's4', title: 'Reasoning', sec: SEC, order: 4,
  enter(S) {
    const E = prevEnd(S), B1 = E.B, L = (S.L = H.lens(E.L));
    const toks = (S.toks = ST.PROMPT.map((p, i) => H.findTok(S, p.id) || H.restIn(S, B1, p.id, B1.slotOf(ST.ANSWER[i]))));
    toks.forEach((t, i) => { H.freeze(t); t.wn = i; t.lit = t.lit || 0; });
    const B2 = (S.B2 = lower(S, B1, FIELDS[1])), B3 = (S.B3 = lower(S, B2, FIELDS[2]));
    S.B1 = B1; S.boards4 = [B1, B2, B3];
    for (const B of [B2, B3]) { B.alpha = 0; B.labelAlpha = 0; }
    const n0 = L.count - ST.ANSWER.length;            // the answer is the end of s3's line
    S.passAt = [n0]; S.marks = [];

    // the answer greys into a draft, word by word
    const toDraft = (from) => ST.ANSWER.forEach((_, j) => S.later(j * 0.085, () => { const w = L.words[from + j]; if (w) { w.style = 'draft'; w.alpha = 0.2; w.hl = 0; } }));
    // pull back to show the next board (it fades in as it comes into view); room for the next pass in the line
    const reveal = (B, pass, dur) => {
      S.passAt[pass] = L.count;
      L.add(ST.PASSES[pass], { hidden: true, style: 'lit' });
      S.cam.to(H.fitView(S, L, B.bottom), dur, ease.io);
      S.later(dur * 0.22, () => S.anim(dur * 0.5, (k) => { B.alpha = k; }, ease.sine));
      S.later(dur * 0.45, () => S.anim(dur * 0.4, (k) => { B.labelAlpha = k; }, ease.sine));
    };
    // plan a whole pass ahead: each token's fall starts just under the floor of the slot it rests in (the slot's
    // lander is marked open for the planner; the floor itself stays until the token is let go)
    const plan = (from, to, pass) => toks.map((tok, i) => {
      const k = tok.landed ? tok.landed.k : from.binOf(tok.x), k2 = to.slotOf(ST.PASSES[pass][i]);
      const y0 = from.bottom - 0.24, vy = -Math.sqrt(2 * S.phys.G * Math.max(0.05, tok.y - y0));
      from.lander.open[k] = 1;
      const job = to.plan({ kind: 1, tok: tok.tok, shape: tok.shape, x: tok.x, y: y0, th: tok.th, vx: 0, vy, w: 0 }, k2, {
        onRelease: () => { from.openSlots(true, [k]); from.light(k, 1.3); },
      });
      Object.assign(job, { tok, i, k, k2, from, to, pass });
      return job;
    });
    // let token i go: its floor opens and it falls along its plan onto its slot in the board below
    const drop = (job) => {
      const tok = job.tok;
      Object.assign(tok, { vx: 0, vy: 0, w: 0, lit: 1, from: { B: job.from, k: job.k }, goal: { B: job.to, k: job.k2, pass: job.pass }, sT: 0, settled: false });
      job.release(tok);
    };
    // a token landing on its slot writes its word into its place in the pass (green where it changed)
    const onLand = (B) => (b, k) => {
      if (b.kind !== 1 || b.wn === undefined || !b.goal || b.goal.B !== B) return;
      const p = b.goal.pass, i = b.wn, w = B.labels[k].t, at = S.passAt[p] + i;
      const style = w !== ST.PASSES[p - 1][i] ? 'correct' : 'lit';
      const from = H.toNative(L, { x: B.binX(k), y: B.bottom + B.slotH * 0.55 });
      L.text(at, w).reveal(at, { from, style, flyDur: 1.25 });
      if (style === 'correct') S.marks.push({ B, k, t0: S.t });
      S.got = S.got || {}; S.got[p + ':' + i] = { w, k, want: b.goal.k };
    };
    B2.onLand = onLand(B2); B3.onLand = onLand(B3);

    // s3's tokens roll to the middle of their slots (if they are not there already): every fall below then starts from
    // a known pose, whatever s3 left
    S.at(0.15, () => toks.forEach((t) => { const k = t.landed ? t.landed.k : B1.binOf(t.x); t.landed = { lander: B1.lander, k, t: S.phys.time }; H.settleTo(S, t, B1, k, 0.8); }));
    S.at(T.draft1, () => toDraft(n0));
    S.at(T.zoom1, () => { reveal(B2, 1, T.zoom1Dur); S.jobs1 = plan(B1, B2, 1); });
    ST.PROMPT.forEach((_, i) => S.at(T.drop1 + i * STEP, () => drop(S.jobs1[i])));
    S.at(T.draft2, () => toDraft(S.passAt[1]));
    S.at(T.zoom2, () => { reveal(B3, 2, T.zoom2Dur); S.jobs2 = plan(B2, B3, 2); });
    ST.PROMPT.forEach((_, i) => S.at(T.drop2 + i * STEP, () => drop(S.jobs2[i])));
    // the last pass read once more, left to right
    S.at(T.glow, () => ST.PASSES[2].forEach((_, j) => S.later(j * 0.07, () => L.hl(S.passAt[2] + j, 0.9))));
  },
  // a corrected word's slot glows green for a moment as its token lands
  draw(S, R) {
    for (const m of S.marks) {
      const a = clamp(1 - (S.t - m.t0 - 1.2) / 1.8); if (a <= 0) continue;
      const r = m.B.slotRect(m.k), ap = a * m.B.alpha;
      R.rect(r.x + 0.04, r.y, r.w - 0.08, r.h * 0.92, { fill: 'rgba(147,242,201,' + (0.16 * ap).toFixed(3) + ')' });
      R.line(r.x + 0.06, r.y + 0.03, r.x + r.w - 0.06, r.y + 0.03, { color: AF.COL.green, alpha: 0.9 * ap, width: 0.05, minPx: 1.5 });
    }
  },
  update(S) {
    for (const tok of S.toks) {
      // the slot it left closes again once it is clear of the board
      if (tok.from && !tok.pin && tok.y < tok.from.B.bottom - 0.7) { tok.from.B.openSlots(false, [tok.from.k]); tok.from = null; }
      // landed on its slot: settle in the middle of it, stop glowing
      const g = tok.goal;
      if (g && !tok.settled && !tok.settling && !tok.path && !tok.pin && tok.landed && tok.landed.lander === g.B.lander) {
        tok.sT += S.dt;
        if ((tok.sT > 0.3 && Math.hypot(tok.vx, tok.vy) < 0.8) || tok.sT > 1.1) {
          H.settleTo(S, tok, g.B, tok.landed.k);
          const l0 = tok.lit; S.anim(1.2, (k) => { tok.lit = l0 * (1 - k); }, ease.sine);
        }
      }
    }
  },
});
})();
