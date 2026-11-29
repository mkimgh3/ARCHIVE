// s7 compaction: the wall of text has reached the context limit. About a quarter of it (AF.STORY.KEEP: words,
// phrases, whole clauses) lights up piece by piece; the rest dims and crumbles away as dust; the kept pieces slide
// together into one small block, which resolves into AF.STORY.COMPACT. The conversation carries on from it: the block
// and a new question fall through the board as a light rain, and a short answer is written below.
// Uses the context kit AF.CTX from s6-context.js.
(() => {
'use strict';
const AF = window.AF, U = AF.util, ST = AF.STORY, COL = AF.COL;
const { clamp, lerp, ease } = U;

const T = {
  limit: 0.45,      // the context-limit mark draws in and pulses
  select: 2.1,      // first kept piece lights up
  per: 0.36,        // seconds between pieces
  dim: 3.0,         // the rest starts to dim
  crumble: 7.3,     // … and crumbles, in reading order, over crumbleDur
  crumbleDur: 2.1,
  slide: 9.9,       // kept pieces slide together into one block
  frame: 11.7,      // … which gets its outline once it has gathered
  resolve: 12.9,    // the block resolves into the compact context
  type: 15.3,       // the next question
  sweep: 16.4,      // compact block + question fall
  deadline: 21.4,   // the short answer is written by then
};
const LIMIT_COL = '#ff9a52';

AF.scene({
  id: 's7', title: 'Compaction', sec: 25, order: 7,
  enter(S) {
    const CTX = AF.CTX;
    if (!CTX || !AF.ends || !AF.ends.s6) { console.error('s7 needs s6-context.js (AF.CTX, AF.ends.s6)'); return; }
    const { B, col, K } = AF.ends.s6(S);
    K.follow = true;
    // the limit sits where the wall has grown to: portrait above the column, landscape below it
    const lim = (S.lim = { a: 0, draw: 0, pulse: 0, y: col.p ? col.top + 0.16 : col.bottom - 0.3 });

    // 1. the wall has hit the limit: a dashed amber line draws across and pulses; the counter turns amber
    S.at(T.limit, () => {
      S.anim(0.55, (k) => { lim.draw = k; lim.a = 1; }, ease.out);
      S.anim(2.2, (k) => { lim.pulse = k; });
      S.anim(0.6, (k) => { K.counterCol = CTX.mix(COL.sub, LIMIT_COL, k); });
    });

    // the turns that come after compaction (hidden until then)
    const ask = col.addTurn('user', ST.FATIGUE.ask, { hidden: true });
    const ans = col.addTurn('ai', ST.FATIGUE.answers[0], { hidden: true });
    const tail = () => [...ask.words, ...ans.words];

    // 2. selection: the kept pieces light up one after another; everything else dims
    col.frozen = true;
    const pieces = ST.KEEP.map(([ti, sub]) => col.find(ti, sub));
    const keptSet = new Set(); pieces.forEach((p) => p.forEach((w) => keptSet.add(w)));
    const old = col.words.filter((w) => w.turn !== ask && w.turn !== ans);
    const kept = old.filter((w) => keptSet.has(w));   // reading order
    const rest = old.filter((w) => !keptSet.has(w));
    pieces.forEach((p, i) => p.forEach((w, j) => S.at(T.select + i * T.per + j * 0.045, () => { w.keepT = 1; w.hl = 1; w.hlDecay = 1.2; })));
    rest.forEach((w, i) => S.at(T.dim + (i / rest.length) * 1.2, () => { w.dimT = 1; }));

    // 3. the rest crumbles away, in reading order; the bubbles go with their words
    rest.forEach((w, i) => S.at(T.crumble + (i / rest.length) * T.crumbleDur + S.rand(0, 0.12), () => {
      const t = w.turn;
      if (t.who === 'user' && !t._fading) { t._fading = true; S.anim(0.45, (k) => { t.boxA = 1 - k; }); }
      CTX.crumble(S, w, { k: 0.8 });
    }));
    S.at(T.crumble + T.crumbleDur + 0.2, () => S.anim(0.8, (k) => { lim.a = 1 - k; K.counterCol = CTX.mix(LIMIT_COL, COL.sub, k); }));

    // 4. the kept pieces slide together into one block (a single 'ctx' turn, in reading order)
    S.at(T.slide, () => {
      const Tk = { who: 'ctx', i: 0, words: kept, text: kept.map((w) => w.text).join(' '), alpha: 1, oy: 0, rigid: false, outline: 0, title: '', boxA: 1 };
      kept.forEach((w, j) => { w.turn = Tk; w.j = j; w.who = 'ctx'; });
      col.turns = [Tk, ask, ans]; col.words = [...kept, ...tail()];
      col.frozen = false; col.rate = 4; col.layout();
      kept.forEach((w, j) => { w.wait = j * 0.028; });   // they gather in reading order, like a zipper
      S.Tk = Tk;
    });
    S.at(T.frame, () => S.anim(0.7, (k) => { S.Tk.outline = k * 0.6; }));

    // 5. … and resolve into the compact context: shared words glide to their new places, the rest fade, new ones appear
    S.at(T.resolve, () => {
      const Tk = S.Tk, old = Tk.words.slice();
      const Tc = col.addTurn('ctx', ST.COMPACT, { hidden: true });
      Tc.outline = 0.6;
      const used = new Set();
      const fresh = [];
      for (const w of Tc.words) {
        const n = CTX.norm(w.text), m = old.find((o) => !used.has(o) && CTX.norm(o.text) === n);
        if (m) {
          used.add(m);
          Object.assign(w, { on: true, placed: true, x: m.x, y: m.y, k: 1, keep: m.keep, keepT: 0, hl: 0.6, hlDecay: 0.8 });
          m.gone = true; m.fade = 0; m.fadeT = 0;
        } else fresh.push(w);
      }
      for (const o of old) if (!used.has(o)) { o.gone = true; o.fadeT = 0; }
      col.turns = [Tc, ask, ans]; col.words = [...Tc.words, ...old.filter((o) => !used.has(o)), ...tail()];
      col.rate = 3.6; col.layout();
      Tc.words.forEach((w, j) => { w.wait = j * 0.02; });
      fresh.forEach((w, i) => S.later(0.35 + i * 0.07, () => { col.reveal(w, { hl: 0.8 }); }));
      S.Tc = Tc;
    });
    S.at(T.resolve + 2.0, () => { col.rate = 7; });

    // 6. life goes on: a question, the compact block and the question fall (a light rain), a short answer
    S.at(T.type, () => CTX.type(S, ask, 0.6));
    S.at(T.sweep, () => {
      const words = col.words.filter((w) => w.on && !w.gone && (w.turn === S.Tc || w.turn === ask));
      const total = words.reduce((n, w) => n + w.tok, 0);
      CTX.sweep(S, words, 1.3, { round: 1 });
      // the field leans a little further toward the funnel with this rain's hits (and lands exactly on D7 below)
      B.train(CTX.D7, { rate: 0.03, noise: 0.003, finish: T.deadline + 0.4 - T.sweep });
      CTX.writer(S, ans, { round: 1, total, deadline: T.deadline, rate: 20 });
    });
    K.onLand.push((b, k) => { if (b.round) B.light(k, 0.55); });
    S.at(T.deadline + 0.6, () => { B.stopTraining(); B.setField(CTX.D7, 1.0, ease.io); });
  },
  update(S, t, dt) { if (AF.CTX) AF.CTX.update(S, dt); },
  draw(S, R) {
    if (!AF.CTX || !S.kit) return;
    AF.CTX.draw(S, R);
    // the context-limit mark
    const lim = S.lim, col = S.kit.col;
    if (lim && lim.a > 0.01 && col) {
      const c = R.ctx, ppu = R.ppu, x0 = col.x0, x1 = col.x0 + col.w, xe = lerp(x0, x1, lim.draw);
      const fl = lim.pulse > 0 && lim.pulse < 1 ? 0.55 + 0.45 * Math.cos(lim.pulse * Math.PI * 6) : 1;
      c.save(); c.globalAlpha = lim.a * fl; c.strokeStyle = LIMIT_COL; c.lineWidth = Math.max(1.2, 0.035 * ppu);
      c.setLineDash([0.16 * ppu, 0.1 * ppu]); c.beginPath(); c.moveTo(R.X(x0), R.Y(lim.y)); c.lineTo(R.X(xe), R.Y(lim.y)); c.stroke(); c.restore();
      const ly = col.p ? lim.y + 0.24 : lim.y - 0.52;
      R.text(AF.CTX.COPY.limit, x1, ly, { font: 'mono', size: 0.4, align: 'right', color: LIMIT_COL, alpha: lim.a * fl * clamp(lim.draw * 1.5 - 0.5), glow: 0.6 });
    }
  },
});

// s7's end, rebuilt from scratch: the compact block at the top of the column, the question and its short answer,
// the drifted field, the camera framing them
AF.ends = AF.ends || {};
AF.ends.s7 = (S) => {
  const CTX = AF.CTX, K = CTX.init(S);
  const B = (S.B = CTX.board(S, CTX.D7));
  const col = (S.col = K.col = new CTX.Column(S, B));
  const Tc = col.addTurn('ctx', ST.COMPACT); Tc.outline = 0.6;
  col.addTurn('user', ST.FATIGUE.ask);
  col.addTurn('ai', ST.FATIGUE.answers[0]);
  col.snap();
  K.counterA = 1; K.countShown = K.count = col.tokens();
  K.camFn = () => CTX.cam(S, B, col);
  S.cam.set(K.camFn());
  return { B, col, K, Tc };
};
})();
