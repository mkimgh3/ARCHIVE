// s8 fatigue and reset: the conversation keeps going ("Any other ideas for the facade?"), five short rounds, and the
// field, once like smooth gaussian noise, is combed by its own traffic: every ball nudges the flaps it hits a little
// toward one broad funnel (the left half all one colour, the right half the other, every flap tilted toward the
// middle), so the change starts where the balls run thickest and a groove deepens round by round: wide spread, a soft
// lean, a groove, the funnel, stuck. The balls stream down the same groove into the same two slots
// ('brick', 'base'), which overflow and blaze while every other slot goes dark; the answers repeat themselves, their
// repeated words in the stream's colour. Then a new chat: the column collapses with a TV flicker, a markdown file drops
// in, and a wave sweeps the board: behind it every flap snaps to the model's default pattern (finer, both colours mixed)
// while a ghost of the stuck pattern fades. The file's lines fall and scatter across all sixteen slots; the old piles
// have gone cold. Uses the context kit AF.CTX from s6-context.js.
(() => {
'use strict';
const AF = window.AF, U = AF.util, ST = AF.STORY, COL = AF.COL, F = ST.FATIGUE;
const { clamp, lerp, ease } = U;

// ===================== extra copy (not in story.js) =====================
// fatigued answers between FATIGUE.answers[0] (s7), [1] and [2], so each of s8's five rounds repeats itself a little
// more than the last
const EXTRA = {
  answers: [
    'Perhaps a brick base with deep reveals, and a lighter skin above it.',
    'Brick base with deep reveals. A brick base, a lighter skin, a brick base.',
    'Brick base. Brick base. Brick base, brick base, brick base.',
  ],
};
// rounds: the question is typed, everything falls, an answer is written. g: how faithfully that round's balls follow
// the field (scatter, lean); the field itself is combed by the hits (B.train toward the funnel)
const ROUNDS = [
  { type: 0.6, typeDur: 0.55, sweep: 1.4, sweepDur: 1.5, deadline: 6.0, ans: EXTRA.answers[0], g: 0.0, speed: 4.5 },
  { type: 6.4, typeDur: 0.5, sweep: 7.2, sweepDur: 1.5, deadline: 11.7, ans: F.answers[1], g: 0.2, speed: 4.6 },
  { type: 12.1, typeDur: 0.5, sweep: 12.9, sweepDur: 1.5, deadline: 17.4, ans: EXTRA.answers[1], g: 0.45, speed: 4.7 },
  { type: 17.8, typeDur: 0.45, sweep: 18.6, sweepDur: 1.5, deadline: 23.1, ans: F.answers[2], g: 0.75, speed: 4.8 },
  { type: 23.5, typeDur: 0.45, sweep: 24.3, sweepDur: 1.5, deadline: 28.8, ans: EXTRA.answers[2], g: 1.0, speed: 4.8 },
];
const T = { train0: 1.2, train1: 27.9, stuck0: 13.5, stuck1: 26.5, reset: 31.0, md: 33.3, wave: 35.0, waveDur: 2.2, flapDur: 0.6, ghostDur: 1.6, mdFall: 38.1, mdLine: 0.9, pilesOut: 50.1 };
const SEC = 52.7;
const STREAM_WORDS = ['brick', 'base'];   // the two slots the funnel feeds (side by side at the centre in AF.CTX.SLOTS)
const STREAM_COL = '#ffbe6e';
const MD_RAIN = '#ead9bd';
// words the fatigued answers keep repeating: in two or more of them, minus the little words
const STOP = new Set(['a', 'the', 'and', 'with', 'above']);
const REPEAT = (() => { const n = new Map(); [...F.answers, ...EXTRA.answers].forEach((a) => new Set(a.split(' ').map((w) => AF.CTX ? AF.CTX.norm(w) : w.toLowerCase())).forEach((w) => n.set(w, (n.get(w) || 0) + 1))); return new Set([...n].filter(([w, c]) => c >= 2 && !STOP.has(w)).map(([w]) => w)); })();
// the markdown's balls are released spread over the slots in this order
const spreadOrder = (nb) => U.shuffle([...Array(nb).keys()], U.rng(808));
const mdText = () => F.md.join('\n');
// TV flicker: post fade keyframes over the reset (seconds after T.reset)
const FLICK = [[0, 0], [0.3, 0], [0.36, 0.55], [0.4, 0.06], [0.46, 0.72], [0.52, 0.18], [0.6, 0.96], [0.72, 1], [0.9, 1], [1.25, 0]];
function flick(t) { for (let i = 1; i < FLICK.length; i++) { const [t1, v1] = FLICK[i], [t0, v0] = FLICK[i - 1]; if (t <= t1) return lerp(v0, v1, clamp((t - t0) / (t1 - t0))); } return 0; }

AF.scene({
  id: 's8', title: 'Fatigue and reset', sec: SEC, order: 8,
  enter(S) {
    const CTX = AF.CTX;
    if (!CTX || !AF.ends || !AF.ends.s7) { console.error('s8 needs s6-context.js and s7-compaction.js (AF.CTX, AF.ends.s7)'); return; }
    const { B, col, K } = AF.ends.s7(S);
    K.follow = true;
    const streams = (S.streams = STREAM_WORDS.map((w) => B.slotOf(w)).filter((k) => k >= 0));
    const sx = streams.map((k) => B.binX(k)), cx = sx.reduce((a, x) => a + x, 0) / sx.length;
    const FUNNEL = CTX.funnel((cx - B.x) / B.scale);
    S.g = 0; S.stuck = 0;

    // 1. convergence, driven by the balls: every hit moves its flap's rest a step toward the funnel (as training did in
    // s2), so the field changes first where the traffic is thickest and the groove deepens round by round. A slow global
    // drift (B.train's finish) is only the backstop that makes sure it has fully arrived by the end of round five.
    S.at(T.train0, () => B.train(FUNNEL, { rate: 0.03, noise: 0.003, finish: T.train1 - T.train0 }));
    S.at(T.train1 + 0.2, () => { B.stopTraining(); B.setField(FUNNEL, 0.4); });
    // the balls' streaks and the flaps' stiffness follow the rounds
    S.at(T.train0, () => S.anim(T.train1 - T.train0, (k) => { B.setTension(lerp(0.5, 0.75, k)); }, ease.lin));
    // the funnel's two slots blaze, every other slot goes dark
    S.at(T.stuck0, () => S.anim(T.stuck1 - T.stuck0, (k) => { S.stuck = k; }, ease.io));
    // the funnel's pull: through the lower half of a converged board a stream narrows gently toward its two slots
    // (a soft drift, no sudden turns), the way the combed flaps hand it on row after row
    S.phys.zones.push({ x1: B.left, x2: B.right, y1: B.slotTop - 0.2, y2: B.y + 0.5,
      fn: (b) => { if (!b.funnel) return; const want = clamp((b.tx - b.x) * 3, -1.6, 1.6); b.vx += (want - b.vx) * b.funnel; } });
    // every ball that reaches a pile becomes a dot in it; the funnel's two slots overflow into a mound
    CTX.piles(S, B, { heap: streams });
    K.onLand.push((b, k) => { if (b.round) B.light(k, b.round === 9 ? 0.8 : 0.7); });
    // the repeated words: tinted wherever they appear in the column, more each round
    const tint = (ri) => { const lvl = ri / (ROUNDS.length - 1); for (const w of col.words) if (REPEAT.has(CTX.norm(w.text))) { w.color = CTX.mix(w.who === 'user' ? COL.user : COL.textSoft, STREAM_COL, 0.2 + 0.8 * lvl); w.glow = 0.05 + 0.45 * lvl; } };
    ROUNDS.forEach((r, ri) => {
      const ask = col.addTurn('user', F.ask, { hidden: true }), ans = col.addTurn('ai', r.ans, { hidden: true });
      S.at(r.type, () => {
        CTX.type(S, ask, r.typeDur);
        const g0 = S.g, s0 = S.post.streak;
        S.anim(0.6, (k) => { S.phys.speed = lerp(S.phys.speed, r.speed, k); S.g = lerp(g0, r.g, k); S.post.streak = lerp(s0, 1 + 1.7 * r.g, k); S.post.trail = 0.55 + 0.2 * S.g; });
      });
      S.at(r.sweep, () => {
        tint(ri);
        const words = col.words.filter((w) => w.on && !w.gone && w.turn.i <= ask.i);
        const total = words.reduce((n, w) => n + w.tok, 0);
        // as the field converges the balls follow it more faithfully (less scatter per bounce, a lean toward the slots)
        CTX.sweep(S, words, r.sweepDur, { round: ri + 1, onBall: (b) => {
          if (!b) return;
          const g = r.g;
          b.pile = true; b.stay = true; b.tx = sx[b.x < cx ? 0 : sx.length - 1]; b.sg = 4.5 * g * g; b.sy = 99; b.leanMax = 0.4 + 1.4 * g; b.sc = Math.max(0.2, 1 - 0.85 * g); b.ghost = g > 0.15; b.funnel = 0.02 * g * g;
        } });
        CTX.writer(S, ans, { round: ri + 1, total, deadline: r.deadline, rate: 20, onWord: (w) => { if (REPEAT.has(CTX.norm(w.text))) { const lvl = ri / (ROUNDS.length - 1); w.color = CTX.mix(COL.textSoft, STREAM_COL, 0.35 + 0.65 * lvl); w.glow = 0.1 + 0.5 * lvl; } } });
      });
    });

    // 2. reset: the column collapses to a line, the screen flickers; in the black the chat goes, the stuck field stays
    S.at(T.reset, () => {
      S.collapse = { t: 0 }; K.colHidden = true;
      S.anim(1.25, (k) => { const t = k * 1.25; S.post.fade = flick(t); const sp = Math.max(0, Math.sin(Math.PI * clamp((t - 0.3) / 0.45))); S.post.fringe = 0.6 + 2.6 * sp; S.post.bloom = 1 + 0.8 * sp; }, ease.lin, () => { S.post.fade = 0; S.post.fringe = 0.6; S.post.bloom = 1; });
    });
    S.at(T.reset + 0.78, () => {
      for (const b of S.phys.balls) b.alive = false;
      K.fliers.length = 0; K.writers.length = 0; K.sweeps.length = 0; K.dust.length = 0;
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

    // 3. a wave sweeps the board from the file's side: behind it every flap snaps to the default pattern, and a ghost
    // of the stuck pattern fades out; when it reaches the slots the old piles go cold and the dark slots wake
    S.at(T.wave, () => {
      const p = col.p, W0 = B.left - 0.8, W1 = S.cam.x + (S.cam.span * S.cam.aspect) / 2 + 0.5;
      S.wave = { W0, W1, t0: S.t, p, from: Float32Array.from(B.flaps, (f) => f.c.rest), old: Float32Array.from(B.flaps, (f) => f.c.a), to: B.fieldValues(CTX.FRESH), hit: new Uint8Array(B.flaps.length),
        // portrait: top to bottom (outer flaps with their rows); landscape: left to right across the visible field,
        // starting just right of the column
        delay: Float32Array.from(B.flaps, (f) => T.waveDur * (p ? (B.fieldTop - f.c.y) / B.fieldH : clamp((f.c.x - W0) / (W1 - W0)))),
        ghost: B.flaps.map((f) => ({ x: f.c.x, y: f.c.y, a: f.c.a, hl: f.c.hl, glow: 0 })) };
      B.setTension(0.5);
      S.post.streak = 1.5; S.post.trail = 0.55;
      const tCool = T.waveDur * (p ? 0.97 : clamp((cx - W0) / (W1 - W0)));
      S.later(tCool, () => {
        S.anim(0.7, (k) => { S.stuck = 1 - k; }, ease.out);
        CTX.pileCool(S);
        S.later(1.4, () => S.anim(5.5, (k) => { K.piles.oldA = 1 - k; }, ease.sine));
      });
    });

    // the hold: once the spread has been seen, the little piles fade, leaving the fresh field and the file
    S.at(T.pilesOut, () => S.anim(1.4, (k) => { K.piles.alpha = 1 - k; }, ease.sine, () => { K.piles.dots.length = 0; K.piles.n.fill(0); K.piles.alpha = 1; }));
    // 4. the markdown's lines light up and fall, released all across the board; the fresh field scatters them
    const order = spreadOrder(B.nb); let nMd = 0;
    S.at(T.mdFall, () => {
      const md = S.md, lines = [];
      for (const w of md.words) { if (w.nl || !lines.length) lines.push([]); lines[lines.length - 1].push(w); }
      lines.forEach((ln, li) => S.at(T.mdFall + li * T.mdLine, () => CTX.sweep(S, ln, T.mdLine * 0.8, { round: 9, color: MD_RAIN, hlDecay: 0.7, mult: 2,
        // released over its slot (kept off the side walls, which would carry it straight down), leaning that way
        toX: () => { const k = order[nMd++ % order.length]; return clamp(B.binX(k) + S.rand(-0.14, 0.14), B.left + 0.75, B.right - 0.75) + (k === 0 ? -0.0001 : k === B.nb - 1 ? 0.0001 : 0); },
        onBall: (b) => { if (!b) return; b.pile = true; b.stay = true; const k = b.x <= B.left + 0.76 ? 0 : b.x >= B.right - 0.76 ? B.nb - 1 : B.binOf(b.x); b.tx = B.binX(k); b.sg = 4; b.sy = 99; b.leanMax = 1.3; b.ghost = true; } })));
    });
  },
  update(S, t, dt) {
    if (!AF.CTX) return;
    AF.CTX.update(S, dt);
    const W = S.wave, B = S.B;
    if (W) {
      const tt = S.t - W.t0;
      B.flaps.forEach((f, i) => {
        const k = clamp((tt - W.delay[i]) / T.flapDur);
        if (k > 0 && !W.hit[i]) { W.hit[i] = 1; f.c.glow = 1; f.c.w += (W.to[i] - W.from[i]) * 5; }
        f.c.rest = f.c.base = lerp(W.from[i], W.to[i], ease.io(k));
      });
      if (tt > T.waveDur + T.flapDur && !W.set) { W.set = true; B.setField(AF.CTX.FRESH, 0); }
      if (tt > T.waveDur + T.ghostDur + 0.2) S.wave = null;
    }
    if (S.stuck > 0.3 && S.streams) for (const k of S.streams) B.light(k, 0.6 + 0.6 * S.stuck);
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
    const W = S.wave, B = S.B;
    // stuck: every slot but the funnel's two goes dark; those two blaze
    if (S.stuck > 0.01 && S.streams) {
      const a = S.stuck;
      c.save(); c.fillStyle = '#000'; c.globalAlpha = 0.66 * a;
      for (let k = 0; k < B.nb; k++) if (!S.streams.includes(k)) { const x0 = R.X(B.left + k * B.bw) + 1, x1 = R.X(B.left + (k + 1) * B.bw) - 1, y0 = R.Y(B.slotTop), y1 = R.Y(B.bottom); c.fillRect(x0, y0, x1 - x0, y1 - y0); }
      // and the filler slots of the endless field, both sides
      if (B.ext) for (const sd of [-1, 1]) { const xa = R.X(sd < 0 ? B.left - B.ext : B.right), xb = R.X(sd < 0 ? B.left : B.right + B.ext); c.fillRect(xa, R.Y(B.slotTop), xb - xa, R.Y(B.bottom) - R.Y(B.slotTop)); }
      c.restore();
      if (R.gl) for (const k of S.streams) R.glow(B.binX(k), B.bottom + B.slotH * 0.55, 1.05, { alpha: 0.3 * a, rgb: '255,196,120' });
      // their words blaze: white on a dark strip cut into the lit pile, so they read through the glow
      const maxL = B.slotH * 0.86 * ppu, la = clamp(a * 1.5 - 0.3);
      for (const k of S.streams) {
        const t = B.labels[k].t; let size = Math.min(B.bw * ppu * 0.66, 26 * (ppu / 40) + 4); const wd = AF.measure(t, 'mono', 400) * size; if (wd > maxL) size *= maxL / wd;
        const sxk = R.X(B.binX(k)), syk = R.Y(B.bottom + B.slotH * 0.5);
        c.save(); c.globalAlpha = 0.72 * la; c.fillStyle = '#120a03'; c.fillRect(sxk - size * 0.55, syk - wd / 2 - size * 0.3, size * 1.1, wd + size * 0.6); c.restore();
        R.screenText(t, sxk, syk, { font: 'mono', size, color: '#fff8ec', align: 'center', base: 'middle', rot: -Math.PI / 2, alpha: la, glow: 1 });
      }
    }
    // the stuck pattern's ghost: each flap's old stroke lingers a moment after the wave has turned it, fading
    if (W && W.ghost) {
      const tt = S.t - W.t0, bands = [[], [], [], []];
      W.ghost.forEach((g, i) => { const k = (tt - W.delay[i]) / T.ghostDur; if (k <= 0 || k >= 1) return; bands[Math.min(3, Math.floor(k * 4))].push(g); });
      [0.5, 0.32, 0.18, 0.07].forEach((al, j) => { if (bands[j].length) R.flaps(bands[j], { alpha: al, lw: B.fh * 2, dots: false }); });
    }
    // the wave front
    if (W) {
      const tt = S.t - W.t0, k = tt / T.waveDur;
      if (k > -0.05 && k < 1.15) {
        const a = clamp(1 - Math.abs(k - 0.5) * 1.6) * 0.9 + 0.1;
        c.save();
        if (W.p) {
          const y = B.fieldTop + 0.3 - k * (B.fieldH + 0.6), sy = R.Y(y), h = 0.7 * ppu, x0 = R.X(B.left - B.ext), x1 = R.X(B.right + B.ext);
          const g = c.createLinearGradient(0, sy - h, 0, sy + h); g.addColorStop(0, 'rgba(255,236,206,0)'); g.addColorStop(0.5, `rgba(255,236,206,${(0.22 * a).toFixed(3)})`); g.addColorStop(1, 'rgba(255,236,206,0)');
          c.fillStyle = g; c.fillRect(x0, sy - h, x1 - x0, 2 * h);
          c.globalAlpha = 0.55 * a; c.strokeStyle = '#fff4e4'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x0, sy); c.lineTo(x1, sy); c.stroke();
        } else {
          const x = W.W0 + k * (W.W1 - W.W0), sx = R.X(x), w = 0.7 * ppu, y0 = R.Y(B.fieldTop + 0.4), y1 = R.Y(B.fieldBottom - 0.4);
          const g = c.createLinearGradient(sx - w, 0, sx + w, 0); g.addColorStop(0, 'rgba(255,236,206,0)'); g.addColorStop(0.5, `rgba(255,236,206,${(0.22 * a).toFixed(3)})`); g.addColorStop(1, 'rgba(255,236,206,0)');
          c.fillStyle = g; c.fillRect(sx - w, y0, 2 * w, y1 - y0);
          c.globalAlpha = 0.55 * a; c.strokeStyle = '#fff4e4'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(sx, y0); c.lineTo(sx, y1); c.stroke();
        }
        c.restore();
      }
    }
  },
});

// s8's end, rebuilt from scratch: the fresh default field, the markdown file as the whole context, the camera framing
// them (the markdown's little piles have faded by then)
AF.ends = AF.ends || {};
AF.ends.s8 = (S) => {
  const CTX = AF.CTX, K = CTX.init(S);
  const B = (S.B = CTX.board(S, CTX.FRESH));
  const col = (S.col = K.col = new CTX.Column(S, B));
  const md = (S.md = col.addTurn('md', mdText(), { title: F.file }));
  col.snap();
  CTX.piles(S, B);
  K.counterA = 1; K.countShown = K.count = col.tokens();
  K.camFn = () => CTX.cam(S, B, col);
  S.cam.set(K.camFn());
  return { B, col, K, md };
};
})();
