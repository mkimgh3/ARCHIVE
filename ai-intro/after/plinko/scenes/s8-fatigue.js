// s8 fatigue and reset: the conversation keeps going ("Any other ideas for the facade?") and every round the field,
// once like smooth gaussian noise, converges toward a few aligned streams. Balls pile into the same three slots, the
// answers repeat themselves (their repeated words glow in the stream colour). Then a new chat: the column collapses
// with a TV flicker, a markdown file drops in, a wave sweeps the board and every flap snaps back to the model's default
// pattern, and the file's lines fall through the fresh field, spreading across many slots.
// Uses the context kit AF.CTX from s6-context.js.
(() => {
'use strict';
const AF = window.AF, U = AF.util, ST = AF.STORY, COL = AF.COL, F = ST.FATIGUE;
const { clamp, lerp, ease } = U;

// rounds: the question is typed, everything falls, an answer is written (answers in order; the last one twice)
const ROUNDS = [
  { type: 0.7, typeDur: 0.65, sweep: 1.7, sweepDur: 1.7, deadline: 8.0, ans: 1, speed: 4.6 },
  { type: 8.5, typeDur: 0.55, sweep: 9.4, sweepDur: 1.7, deadline: 15.4, ans: 2, speed: 5.0 },
  { type: 15.8, typeDur: 0.5, sweep: 16.6, sweepDur: 1.7, deadline: 21.6, ans: 2, speed: 5.2 },
];
const T = { conv0: 0.8, conv1: 13.4, reset: 22.7, md: 24.6, wave: 25.9, waveDur: 1.1, mdFall: 28.1, mdLine: 0.78 };
const STREAM_WORDS = ['brick', 'base', 'skin'];   // the slots the streams run into (labels in AF.CTX.SLOTS)
const STREAM_COL = '#ffbe6e';
const MD_RAIN = '#ead9bd';
// words the fatigued answers keep repeating: in two or more of FATIGUE.answers, minus the little words
const STOP = new Set(['a', 'the', 'and', 'with', 'above']);
const REPEAT = (() => { const n = new Map(); F.answers.forEach((a) => new Set(a.split(' ').map((w) => AF.CTX ? AF.CTX.norm(w) : w.toLowerCase())).forEach((w) => n.set(w, (n.get(w) || 0) + 1))); return new Set([...n].filter(([w, c]) => c >= 2 && !STOP.has(w)).map(([w]) => w)); })();
// where the markdown's balls are steered (an even spread over the slots), shared with AF.ends.s8
const spreadOrder = (nb) => U.shuffle([...Array(nb).keys()], U.rng(808));
const mdText = () => F.md.join('\n');
// TV flicker: post fade keyframes over the reset (seconds after T.reset)
const FLICK = [[0, 0], [0.3, 0], [0.36, 0.55], [0.4, 0.06], [0.46, 0.72], [0.52, 0.18], [0.6, 0.96], [0.72, 1], [0.9, 1], [1.25, 0]];
function flick(t) { for (let i = 1; i < FLICK.length; i++) { const [t1, v1] = FLICK[i], [t0, v0] = FLICK[i - 1]; if (t <= t1) return lerp(v0, v1, clamp((t - t0) / (t1 - t0))); } return 0; }

AF.scene({
  id: 's8', title: 'Fatigue and reset', sec: 40.5, order: 8,
  enter(S) {
    const CTX = AF.CTX;
    if (!CTX || !AF.ends || !AF.ends.s7) { console.error('s8 needs s6-context.js and s7-compaction.js (AF.CTX, AF.ends.s7)'); return; }
    const { B, col, K } = AF.ends.s7(S);
    K.follow = true;
    const streams = STREAM_WORDS.map((w) => B.slotOf(w)).filter((k) => k >= 0);
    const chanX = streams.map((k) => B.binX(k));
    const CHAN = AF.FIELD.chan(chanX.map((x) => (x - B.x) / B.scale));
    const nearest = (x) => chanX.reduce((a, q) => (Math.abs(q - x) < Math.abs(a - x) ? q : a), chanX[0]);
    S.conv = 0;

    // 1. convergence: the field blends from the conversation's noise-like field into three aligned streams
    const from = B.fieldValues(CTX.DRIFT), to = B.fieldValues(CHAN);
    S.at(T.conv0, () => S.anim(T.conv1 - T.conv0, (k) => {
      S.conv = k;
      B.flaps.forEach((f, i) => { f.c.rest = f.c.base = lerp(from[i], to[i], k); });
      B.setTension(lerp(0.5, 0.72, k));
    }, ease.sine));
    // under the last rows the converged groove carries its stream straight into the slot below it
    S.phys.zones.push({ x1: B.left, x2: B.right, y1: B.slotTop + 0.05, y2: B.fieldBottom + 3 * B.DY,
      fn: (b) => { if (!b.steer || b.tx === null || b.tx === undefined) return; const want = clamp((b.tx - b.x) * 7, -4, 4); b.vx += (want - b.vx) * b.steer; } });
    // every ball that lands stays, as a dot in its slot's pile
    CTX.piles(S, B, { cap: 44 });
    K.onLand.push((b, k) => { if (!b.round) return; CTX.pileAdd(S, k, b); b.alive = false; B.light(k, b.round === 9 ? 0.8 : 0.7); });
    // the stream words: tinted wherever they appear, a little more each round
    const tint = (lvl) => { for (const w of col.words) if (REPEAT.has(CTX.norm(w.text))) { w.color = CTX.mix(w.who === 'user' ? COL.user : COL.textSoft, STREAM_COL, Math.min(1, 0.35 + 0.3 * lvl)); w.glow = 0.12 + 0.18 * lvl; } };
    ROUNDS.forEach((r, ri) => {
      const ask = col.addTurn('user', F.ask, { hidden: true }), ans = col.addTurn('ai', F.answers[r.ans], { hidden: true });
      S.at(r.type, () => { CTX.type(S, ask, r.typeDur); S.anim(0.6, (k) => { S.phys.speed = lerp(S.phys.speed, r.speed, k); }); });
      S.at(r.sweep, () => {
        tint(ri);
        const words = col.words.filter((w) => w.on && !w.gone && w.turn.i <= ask.i);
        const total = words.reduce((n, w) => n + w.tok, 0);
        // the balls lean toward the nearest stream more and more as the field converges
        CTX.sweep(S, words, r.sweepDur, { round: ri + 1, onBall: (b) => { if (!b) return; const g = U.smooth((S.conv - 0.3) / 0.6); b.tx = nearest(b.x); b.sg = 4.5 * g * g; b.sy = 99; b.leanMax = 0.35 + 1.3 * g; b.sc = Math.max(0.2, 1 - 0.85 * g); b.ghost = g > 0.2; b.steer = 0.07 * g * g; } });
        CTX.writer(S, ans, { round: ri + 1, total, deadline: r.deadline, rate: 20, onWord: (w) => { if (REPEAT.has(CTX.norm(w.text))) { w.color = STREAM_COL; w.glow = 0.3 + 0.2 * ri; } } });
      });
    });

    // 2. reset: the column collapses to a line, the screen flickers; in the black, everything from the chat goes
    S.at(T.reset, () => {
      S.collapse = { t: 0 }; K.colHidden = true;
      S.anim(1.25, (k) => { const t = k * 1.25; S.post.fade = flick(t); const sp = Math.max(0, Math.sin(Math.PI * clamp((t - 0.3) / 0.45))); S.post.fringe = 0.6 + 2.6 * sp; S.post.bloom = 1 + 0.8 * sp; }, ease.lin, () => { S.post.fade = 0; S.post.fringe = 0.6; S.post.bloom = 1; });
    });
    S.at(T.reset + 0.78, () => {
      for (const b of S.phys.balls) b.alive = false;
      K.fliers.length = 0; K.writers.length = 0; K.sweeps.length = 0; K.dust.length = 0;
      K.piles.dots.length = 0; K.piles.n.fill(0); B.glow.fill(0);
      col.clear(); K.colHidden = false; S.collapse = null; K.count = K.countShown = 0;
      // the new chat's context: the markdown file, waiting above (invisible) so the camera can frame it now
      const md = (S.md = col.addTurn('md', mdText(), { title: F.file }));
      md.rigid = true; md.alpha = 0; md.oy = 7; col.layout(true);
      S.cam.set(K.camFn());
      S.phys.speed = 4.2;
      S.cursor = true;
    });
    // an empty chat for a moment (a blinking cursor), then the file drops in
    S.at(T.md, () => {
      S.cursor = false;
      const md = S.md;
      S.anim(0.95, (k) => { md.oy = 7 * (1 - k); md.alpha = clamp(k * 3); col.layout(); }, ease.outBack, () => { md.oy = 0; col.layout(true); });
    });

    // 3. a wave sweeps the board: every flap snaps back to the default pattern
    S.at(T.wave, () => {
      const p = col.p, tgt = B.fieldValues(AF.FIELD.trained);
      S.wave = { t0: S.t, p, from: Float32Array.from(B.flaps, (f) => f.c.rest), to: tgt, hit: new Uint8Array(B.flaps.length),
        delay: Float32Array.from(B.flaps, (f) => T.waveDur * (p ? (B.fieldTop - f.c.y) / B.fieldH : (f.c.x - B.left) / B.W)) };
      B.setTension(0.5);
    });

    // 4. the markdown's lines light up and fall through the fresh field; they spread across many slots
    const order = spreadOrder(B.nb); let nMd = 0;
    S.at(T.mdFall, () => {
      const md = S.md, lines = [];
      for (const w of md.words) { if (w.nl || !lines.length) lines.push([]); lines[lines.length - 1].push(w); }
      lines.forEach((ln, li) => S.at(T.mdFall + li * T.mdLine, () => CTX.sweep(S, ln, T.mdLine * 0.8, { round: 9, color: MD_RAIN, hlDecay: 0.7,
        onBall: (b) => { if (!b) return; const k = order[nMd++ % order.length]; b.tx = B.binX(k); b.sg = 2.6; b.sy = 99; b.leanMax = 1.0; b.steer = 0.08; b.ghost = true; } })));
    });
  },
  update(S, t, dt) {
    if (!AF.CTX) return;
    AF.CTX.update(S, dt);
    const W = S.wave, B = S.B;
    if (W) {
      const tt = S.t - W.t0;
      B.flaps.forEach((f, i) => {
        const k = clamp((tt - W.delay[i]) / 0.42);
        if (k > 0 && !W.hit[i]) { W.hit[i] = 1; f.c.glow = 1; f.c.w += (W.to[i] - W.from[i]) * 6; }
        f.c.rest = f.c.base = lerp(W.from[i], W.to[i], ease.io(k));
      });
      if (tt > T.waveDur + 0.6) { B.setField(AF.FIELD.trained, 0); S.wave = null; }
    }
    if (S.collapse) S.collapse.t += dt;
  },
  under(S, R) { if (AF.CTX) AF.CTX.under(S, R); },
  draw(S, R) {
    if (!AF.CTX || !S.kit) return;
    const K = S.kit, col = K.col, c = R.ctx, ppu = R.ppu;
    if (K.colHidden) col.alpha = 0;
    AF.CTX.draw(S, R);
    col.alpha = 1;
    // the collapse: the column squashes to a bright line, the line shrinks to a dot, the dot goes out
    if (S.collapse) {
      const t = S.collapse.t, cx = R.X(col.x0 + col.w / 2), cy = R.Y((col.topNow + col.bottomNow) / 2);
      if (t < 0.3) {
        const sy = lerp(1, 0.012, ease.in(clamp(t / 0.3)));
        c.save(); c.translate(cx, cy); c.scale(1, sy); c.translate(-cx, -cy); col.draw(R); c.restore();
      }
      const lw = t < 0.3 ? clamp((t - 0.12) / 0.18) : 1, half = (col.w / 2) * ppu * (t < 0.3 ? 1 : 1 - ease.in(clamp((t - 0.3) / 0.2)));
      const a = t < 0.5 ? lw : 1 - clamp((t - 0.5) / 0.2);
      if (a > 0.01) {
        c.save(); c.globalAlpha = a; c.strokeStyle = '#fff6ea'; c.fillStyle = '#fff6ea'; c.lineWidth = 2.2; c.lineCap = 'round';
        if (half > 1.5) { c.beginPath(); c.moveTo(cx - half, cy); c.lineTo(cx + half, cy); c.stroke(); }
        else { c.beginPath(); c.arc(cx, cy, 2.6, 0, U.TAU); c.fill(); }
        c.restore();
        if (R.gl) R.glow((col.x0 + col.w / 2), (col.topNow + col.bottomNow) / 2, 0.8, { alpha: 0.5 * a });
      }
    }
    // the empty chat's cursor
    if (S.cursor) {
      const on = Math.floor(S.t * 2.6) % 2 === 0;
      if (on) { const x = col.x0 + 0.05, y = col.anchor === 'top' ? col.ay - 0.62 : col.ay + 0.12; R.rect(x, y, 0.05, 0.44, { fill: '#fff4e4' }); }
    }
    // the wave front
    const W = S.wave, B = S.B;
    if (W) {
      const tt = S.t - W.t0, k = tt / T.waveDur;
      if (k > -0.05 && k < 1.15) {
        const a = clamp(1 - Math.abs(k - 0.5) * 1.6) * 0.9 + 0.1;
        c.save();
        if (W.p) {
          const y = B.fieldTop + 0.3 - k * (B.fieldH + 0.6), sy = R.Y(y), h = 0.7 * ppu, x0 = R.X(B.left), x1 = R.X(B.right);
          const g = c.createLinearGradient(0, sy - h, 0, sy + h); g.addColorStop(0, 'rgba(255,236,206,0)'); g.addColorStop(0.5, `rgba(255,236,206,${(0.22 * a).toFixed(3)})`); g.addColorStop(1, 'rgba(255,236,206,0)');
          c.fillStyle = g; c.fillRect(x0, sy - h, x1 - x0, 2 * h);
          c.globalAlpha = 0.55 * a; c.strokeStyle = '#fff4e4'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x0, sy); c.lineTo(x1, sy); c.stroke();
        } else {
          const x = B.left - 0.3 + k * (B.W + 0.6), sx = R.X(x), w = 0.7 * ppu, y0 = R.Y(B.fieldTop + 0.4), y1 = R.Y(B.fieldBottom - 0.4);
          const g = c.createLinearGradient(sx - w, 0, sx + w, 0); g.addColorStop(0, 'rgba(255,236,206,0)'); g.addColorStop(0.5, `rgba(255,236,206,${(0.22 * a).toFixed(3)})`); g.addColorStop(1, 'rgba(255,236,206,0)');
          c.fillStyle = g; c.fillRect(sx - w, y0, 2 * w, y1 - y0);
          c.globalAlpha = 0.55 * a; c.strokeStyle = '#fff4e4'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(sx, y0); c.lineTo(sx, y1); c.stroke();
        }
        c.restore();
      }
    }
  },
});

// s8's end, rebuilt from scratch: the fresh default field, the markdown file as the whole context, its balls spread
// over the slots, the camera framing them
AF.ends = AF.ends || {};
AF.ends.s8 = (S) => {
  const CTX = AF.CTX, K = CTX.init(S);
  const B = (S.B = CTX.board(S, AF.FIELD.trained));
  const col = (S.col = K.col = new CTX.Column(S, B));
  const md = (S.md = col.addTurn('md', mdText(), { title: F.file }));
  col.snap();
  CTX.piles(S, B, { cap: 44 });
  const order = spreadOrder(B.nb), n = md.words.reduce((s, w) => s + w.tok, 0), counts = new Array(B.nb).fill(0);
  for (let i = 0; i < n; i++) counts[order[i % order.length]]++;
  CTX.pileFill(S, counts, MD_RAIN);
  K.counterA = 1; K.countShown = K.count = col.tokens();
  K.camFn = () => CTX.cam(S, B, col);
  S.cam.set(K.camFn());
  return { B, col, K, md };
};
})();
