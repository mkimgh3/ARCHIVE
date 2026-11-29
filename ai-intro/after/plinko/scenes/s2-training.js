// s2: training. The gibberish clears away (each nonsense word fades as its token drops out of its slot). A wall of
// ordinary text comes down over the board, far wider than it and endless upward. Close up, single words peel off the
// wall's bottom edge, turn into small balls and fall; every hit nudges its flap a little toward the trained field, and
// the flap takes colour from its tilt (its value flashes beside it). Then wide, as a time-lapse: the wall scrolls ever
// faster, the words pour off it as a torrent, the counter runs up to two trillion, and a coloured vector field emerges
// out of the grey. The rain thins, the wall fades, the question comes back alone, and the trained field holds.
(() => {
'use strict';
const AF = window.AF, U = AF.util, ST = AF.STORY, { clamp, lerp, ease } = U;

// ---- copy s2 needs that story.js lacks ----
const S2_COPY = { counter: 'TOKENS READ' };
const TOTAL = 2e12;   // where the counter stops: two trillion tokens

// ---- timeline (scene seconds) ----
const T = {
  clear: 0.35,               // each gibberish word fades as its token drops out of its slot
  wall: 1.0,                 // the wall of text comes down over the board
  push: 3.2,                 // camera in to the wall's edge and the first rows of flaps
  pull: 10.1,                // camera back out; the wall starts to scroll, the rain builds
  ramp1: 14.4,               // full torrent
  cnt0: 10.9, cnt1: 23.6,    // the counter counts real balls, then runs as a time-lapse to TOTAL
  thin0: 21.6, thin1: 24.6,  // the rain thins, the wall fades
  fin: 24.2,                 // the trained field has fully arrived
  back: 24.9,                // camera to the standard view
  line: 25.6,                // the question comes back
  sec: 30.8,
};
// close up: [time, target x, peel duration]: single words, slow and countable, then quicker
const PEELS = [[5.1, -0.3, 1.35], [6.55, 0.55, 1.05], [7.55, -0.95, 0.9], [8.25, 0.2, 0.8], [8.8, 1.05, 0.7], [9.25, -0.55, 0.6], [9.6, 0.85, 0.5], [9.9, -1.2, 0.45]];

// ---- the wall of text: columns of paragraphs (VT323, drawn scaled to an exact 0.4 em advance) ----
// Lines are numbered from the bottom (0) upward, endlessly; each paragraph still reads top to bottom. The columns over
// the field (the board and its endless sides, |k| <= OVER) rain: their words peel off at the edge E (+ a ragged jitter
// J); the others fade out there. The rain thins toward the far edges (RAINF) and only falls where the camera can see,
// shared out so that the balls in flight stay within budget whatever the screen's shape.
const RAIN = '#a8937a';   // the torrent's balls: a touch dimmer than the engine's rain so the field reads through
const WALL = { size: 0.3, lh: 0.4, chars: 25, gut: 0.35, J: 0.5, side: 7, col: '#c4b7a4', hot: '#fff4e4', V0: 0.16, VMAX: 7.2, VEND: 0.45 };
const OVER = 4, RAINF = [1, 1, 0.75, 0.5, 0.3], RAIN_W = 3.6;   // raining columns, their share of the rain, total share
// out over the endless sides the rain dims with the outer flaps (the renderer's fade: full to 35 % of the way out, gone
// at the far end), in a few colour bands so it still draws as one path per colour; past the dark it is let go (it would
// only pile up against the invisible far walls)
const RAIN_BANDS = [1, 0.8, 0.6, 0.4, 0.22].map((f) => AF.mixHex(RAIN, '#000000', 1 - f));
function rainFade(S, B) {
  if (!(B.ext > 0)) return;
  const half = B.W / 2, e = B.ext;
  for (const b of S.phys.balls) {
    if (b.kind !== 0 || !b.alive || (b.color && b.color !== RAIN && !RAIN_BANDS.includes(b.color))) continue;
    const d = Math.abs(b.x - B.x) - half; if (d <= e * 0.35) { if (b.color !== RAIN) b.color = RAIN; continue; }
    const t = clamp((d - e * 0.35) / (e * 0.65)), f = 1 - t * t * (3 - 2 * t);
    if (f < 0.12) { b.alive = false; continue; }
    b.color = RAIN_BANDS[f > 0.9 ? 0 : f > 0.7 ? 1 : f > 0.5 ? 2 : f > 0.3 ? 3 : 4];
  }
}

const boardOpts = (o) => Object.assign({ x: 0, y: 0, slots: ST.SLOTS }, o, ST.BOARD);
const stdView = (B) => ({ x: 0, y: (B.bottom + B.top + 3.4) / 2, w: 11, h: B.H + 4.4 });
const mkLine = (S, B) => S.line({ x: 0, y: B.top + ST.LINE.dy, size: ST.LINE.size, maxW: ST.LINE.maxW, align: 'left', valign: 'bottom' });

// ---- continuity: s2's end state, rebuilt from scratch (s3 starts here) ----
AF.ends = AF.ends || {};
AF.ends.s2 = (S) => {
  const B = S.board(boardOpts({ field: AF.FIELD.trained }));
  const L = mkLine(S, B);
  L.set(ST.PROMPT, 'normal', { instant: true });
  S.cam.set(stdView(B));
  return { B, L };
};

// s1's end, for when s1 isn't loaded: level board, the 8 tokens resting in the gibberish slots, prompt + gibberish
function s1End(S) {
  const B = S.board(boardOpts({ field: AF.FIELD.level }));
  const L = mkLine(S, B);
  L.set(ST.PROMPT, 'normal', { instant: true });
  L.add(ST.GIBBERISH, { style: 'normal', instant: true, stagger: 0 }); L.snap();
  ST.GIBBERISH.forEach((w, i) => {
    const k = B.slotOf(w), th = S.rand(0, U.TAU);
    const tok = S.token({ id: ST.PROMPT[i].id, x: B.binX(k), y: B.bottom + 0.5, th, R: B.tokenR, pin: true });
    if (!tok) return;
    // rest it on the slot floor: its lowest outline point on the floor
    const xs = tok.shape.xs, co = Math.cos(th), si = Math.sin(th); let lo = 1e9;
    for (let j = 0; j < tok.shape.N; j++) lo = Math.min(lo, xs[2 * j] * si + xs[2 * j + 1] * co);
    tok.y = B.bottom + 0.02 - lo;
    tok.landed = { lander: B.lander, k, t: 0 };
  });
  S.cam.set(stdView(B));
  return { B, L };
}

// ---- wall ----
function makeWall(S, B) {
  const cw = WALL.size * 0.4, colW = WALL.chars * cw, pitch = colW + WALL.gut;
  const W = { E: B.top - 0.15, s: -16, v: 0, alpha: 0, cw, colW, cols: [], pend: [], peel: [], taken: new Set(), pBall: 1, read: 0, norm: 1 };
  for (let k = -WALL.side; k <= WALL.side; k++) {
    const ak = Math.abs(k), over = ak <= OVER && (ak <= 1 || B.ext > 0);   // (a plain board: the three over it)
    W.cols.push({ k, over, rainF: over ? RAINF[ak] : 0, x0: k * pitch - colW / 2, off: ak <= 1 ? 0 : over ? U.hashf(k, 41) * 1.2 : (U.hashf(k, 41) - 0.35) * 2.4,   // (raining columns: nothing at the edge before the scroll starts)
       lines: [], deck: [], r: U.rng(U.hash(S.seed, 'wall', k)), next: 0, tl: new Set(),
      a: ak <= 1 ? 0.5 : (over ? 0.46 : 0.38) * (1 - 0.6 * U.smooth((ak - 1.5) / 4.5)) });
  }
  return W;
}
// one paragraph of 1–4 sentences (shuffled decks of the training text), wrapped and pushed bottom-up
function genPara(col) {
  const n = 1 + Math.floor(col.r() * 4), words = [];
  for (let i = 0; i < n; i++) { if (!col.deck.length) col.deck = U.shuffle(ST.TRAIN, col.r); words.push(...col.deck.pop().split(' ')); }
  const rows = []; let cur = [], len = 0;
  for (const w of words) {
    const need = len ? len + 1 + w.length : w.length;
    if (need > WALL.chars && cur.length) { rows.push(cur); cur = [w]; len = w.length; } else { cur.push(w); len = need; }
  }
  if (cur.length) rows.push(cur);
  for (let i = rows.length - 1; i >= 0; i--) {
    let c0 = 0; const ws = rows[i].map((t) => { const o = { t, c0, n: t.length }; c0 += t.length + 1; return o; });
    col.lines.push({ s: rows[i].join(' '), w: ws });
  }
  col.lines.push({ s: '', w: [] });   // the gap above it (between paragraphs)
}
function lineOf(col, n) { while (col.lines.length <= n) genPara(col); return col.lines[n]; }
const wkey = (col, n, i) => col.k * 1e7 + n * 64 + i;
// the scroll value at which word i of line n leaves the wall (its line's baseline reaches E + jitter)
const spOf = (col, n, i) => col.off + n * WALL.lh - WALL.J * U.hashf(col.k, n, i, 7);
const gone = (W, col, n, i) => W.taken.has(wkey(col, n, i)) || (col.over && W.s >= spOf(col, n, i));

// a word leaves the wall: it lights up, squeezes into a dot and drops as a ball (or just dissolves)
function peelWord(S, W, col, n, i, o = {}) {
  W.taken.add(wkey(col, n, i)); col.tl.add(n);
  const wd = lineOf(col, n).w[i], y = W.E + col.off + n * WALL.lh - W.s;
  const x0 = col.x0 + wd.c0 * W.cw, w = wd.n * W.cw;
  if (o.ball === undefined && !col.vis) return;   // out of sight: the word just goes
  W.peel.push({ t: wd.t, x0, w, cx: x0 + w / 2, y, t0: S.t, dur: o.dur ?? clamp(0.42 / (1 + W.v * 1.6), 0.1, 0.42), ball: o.ball ?? S.rng() < W.pBall * col.rainF * W.norm, lit: !!o.lit, tag: !!o.tag });
}
// close up: take the word nearest x from the lowest line of the column under x that still has one
function peelNear(S, W, x, dur, tag) {
  const col = W.cols.find((c) => c.over && x >= c.x0 - WALL.gut / 2 && x <= c.x0 + W.colW + WALL.gut / 2) || W.cols.find((c) => c.k === 0);
  for (let n = 0; n < 6; n++) {
    const ln = lineOf(col, n); let best = -1, bd = 1e9;
    ln.w.forEach((wd, i) => { if (gone(W, col, n, i)) return; const d = Math.abs(col.x0 + (wd.c0 + wd.n / 2) * W.cw - x); if (d < bd) { bd = d; best = i; } });
    if (best >= 0) { peelWord(S, W, col, n, best, { dur, ball: true, lit: true, tag }); return; }
  }
}
function updateWall(S, W, B, dt) {
  W.s += W.v * dt;
  // which raining columns the camera sees (with a margin), and how the rain is shared out among them
  const c = S.cam, hw = (c.span * c.aspect) / 2 + 1.5; let wsum = 0;
  for (const col of W.cols) { col.vis = col.over && col.x0 < c.x + hw && col.x0 + W.colW > c.x - hw; if (col.vis) wsum += col.rainF; }
  W.norm = Math.min(1, RAIN_W / Math.max(1e-6, wsum));
  // over-board columns: schedule each line's words as it nears the edge, peel the ones whose time has come
  if (W.alpha > 0.02) {
    for (const col of W.cols) {
      if (!col.over) continue;
      while (W.s >= col.off + col.next * WALL.lh - WALL.J - 1e-9) {
        const n = col.next++, ln = lineOf(col, n);
        ln.w.forEach((wd, i) => W.pend.push({ col, n, i, sp: spOf(col, n, i) }));
      }
    }
    let j = 0;
    for (const e of W.pend) {
      if (W.s >= e.sp) { if (!W.taken.has(wkey(e.col, e.n, e.i))) peelWord(S, W, e.col, e.n, e.i); }
      else W.pend[j++] = e;
    }
    W.pend.length = j;
  }
  // peeling words ride down with the wall, then become balls
  let j = 0;
  for (const p of W.peel) {
    p.y -= W.v * dt;
    if (S.t - p.t0 >= p.dur) {
      if (p.ball) {
        const b = S.phys.ball({ x: clamp(p.cx, B.left - B.ext + 0.3, B.right + B.ext - 0.3), y: p.y + WALL.size * 0.3, vx: (S.rng() - 0.5) * 0.3, vy: -Math.min(W.v, 4) / S.phys.speed, r: B.rainR * (p.lit ? 1 : 0.9), color: p.lit ? '#f6e8d2' : RAIN });
        if (b) { b.tag2 = p.tag; W.read++; }
      }
      continue;
    }
    W.peel[j++] = p;
  }
  W.peel.length = j;
}
function drawWall(S, R, W) {
  if (W.alpha <= 0.003) return;
  const c = R.ctx, v = R.view, ppu = v.ppu, px = WALL.size * ppu;
  if (px < 2) return;
  const kx = W.cw / (WALL.size * AF.measure('0', 'mono')), scaled = Math.abs(kx - 1) > 0.01;
  c.save();
  c.font = `400 ${px.toFixed(2)}px ${AF.FONTS.mono}`; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = WALL.col;
  const put = (s, x, sy) => { if (!scaled) { c.fillText(s, R.X(x), sy); return; } c.save(); c.translate(R.X(x), sy); c.scale(kx, 1); c.fillText(s, 0, 0); c.restore(); };
  for (const col of W.cols) {
    if (col.x0 > v.x1 + 0.2 || col.x0 + W.colW < v.x0 - 0.2) continue;
    const ca = W.alpha * col.a; if (ca < 0.01) continue;
    const base = W.E + col.off - W.s;
    const yLo = Math.max(v.y0 - 0.1, col.over ? W.E - 0.05 : W.E - 0.6), yHi = v.y1 + WALL.size;
    const n0 = Math.max(0, Math.ceil((yLo - base) / WALL.lh)), n1 = Math.floor((yHi - base) / WALL.lh);
    for (let n = n0; n <= n1; n++) {
      const ln = lineOf(col, n); if (!ln.s) continue;
      const y = base + n * WALL.lh;
      const a = col.over ? ca : ca * U.smooth((y - (W.E - 0.6)) / 1.5);
      if (a < 0.01) continue;
      c.globalAlpha = a;
      const sy = R.Y(y);
      if (col.over && (y <= W.E + WALL.J + 1e-6 || col.tl.has(n))) {
        for (let i = 0; i < ln.w.length; i++) if (!gone(W, col, n, i)) put(ln.w[i].t, col.x0 + ln.w[i].c0 * W.cw, sy);
      } else put(ln.s, col.x0, sy);
    }
  }
  // the peeling words: brighten, squeeze into a dot
  const dotR = S.B.rainR;
  for (const p of W.peel) {
    const k = clamp((S.t - p.t0) / p.dur), br = U.smooth(k / 0.32), sq = U.smooth((k - 0.3) / 0.45);
    const ta = (1 - U.smooth((k - 0.62) / 0.26)) * lerp(0.55, 1, br) * Math.max(0.35, W.alpha);
    const sx = R.X(p.cx), sy = R.Y(p.y);
    if (ta > 0.01 && 1 - sq > 0.02) {
      c.save(); c.globalAlpha = ta; c.fillStyle = br > 0.5 ? WALL.hot : WALL.col;
      c.translate(sx, sy - px * 0.3); c.scale(kx * (1 - sq), 1 - 0.35 * sq); c.textAlign = 'center';
      c.fillText(p.t, 0, px * 0.3);
      if (br > 0.05) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = ta * 0.5 * br; c.fillStyle = WALL.hot; c.fillText(p.t, 0, px * 0.3); }
      c.restore();
    }
    const dr = dotR * U.smooth((k - 0.42) / 0.45);
    if (dr > 0.002) { c.globalAlpha = Math.max(0.35, W.alpha); c.fillStyle = p.lit ? '#f6e8d2' : '#e6d3b4'; c.beginPath(); c.arc(sx, R.Y(p.y + WALL.size * 0.3), Math.max(0.8, dr * ppu), 0, U.TAU); c.fill(); }
  }
  c.restore();
}

const fmtN = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const fmtA = (a) => (a < -0.004 ? '−' : '+') + Math.abs(a).toFixed(2);

AF.scene({
  id: 's2', title: 'Training', sec: T.sec, order: 2,
  enter(S) {
    const prev = AF.ends.s1 ? AF.ends.s1(S) : s1End(S);
    const B = (S.B = (prev && prev.B) || S.boards[0]);
    const L = (S.L = (prev && prev.L) || S.lines[0]);
    const n0 = ST.PROMPT.length;
    S.phys.speed = 4.2;
    S.glowCap = 1; S.tags = new Map(); S.tagOn = true; S.cnt = 0; S.cntA = 0;
    const W = (S.W = makeWall(S, B));

    // 1. the gibberish clears: each word fades as its token drops out of its slot (the floors open, then close)
    const toks = S.phys.balls.filter((b) => b.kind === 1);
    ST.GIBBERISH.forEach((w, i) => S.at(T.clear + i * 0.075, () => {
      const k = B.slotOf(w);
      if (n0 + i < L.count) L.hide(n0 + i);
      if (k < 0) return;
      B.openSlots(true, [k]);
      for (const tk of toks) if (tk.alive && B.binOf(tk.x) === k && tk.y < B.slotTop) { tk.pin = false; tk.landed = null; tk.vy = Math.min(tk.vy, -0.6); tk.gm = 1; }
    }));
    S.at(T.clear + 1.25, () => {
      B.openSlots(false);
      const left = toks.filter((tk) => tk.alive && tk.y > B.bottom - 0.4);   // anything still on the board (none, normally) fades
      if (left.length) S.anim(0.3, (k) => { for (const tk of left) tk.alpha = 1 - k; });
    });
    S.at(T.clear + 1.6, () => { for (const tk of toks) tk.alive = false; L.clear(n0); for (let i = 0; i < n0; i++) L.style(i, 'normal'); });
    // the question dims away while the wall comes down
    S.at(0.8, () => { const a0 = L.alpha; S.anim(1.3, (k) => { L.alpha = a0 * (1 - k); }, ease.sine); });

    // 2. the wall comes down into place, endless above and to the sides
    S.at(T.wall, () => S.anim(2.6, (k) => { W.s = lerp(-16, -WALL.J - 0.08, k); W.alpha = clamp(k * 1.5); }, ease.out));

    // 3. close up: single words peel off and fall in slow motion; each hit visibly turns its flap a little
    S.at(T.push, () => {
      S.cam.to({ x: 0.05, y: B.top - 0.55, w: 3.8, h: 5.6 }, 2.6, ease.io);
      S.anim(2.2, (k) => { S.phys.speed = lerp(4.2, 1.3, k); }, ease.io);
    });
    S.at(PEELS[0][0], () => {
      B.train(AF.FIELD.trained, { rate: 0.3, noise: 0.012, finish: T.fin - PEELS[0][0] });
    });
    PEELS.forEach(([t, x, d], i) => S.at(t, () => peelNear(S, W, x, d, i < 5)));   // the first few show their flaps' values

    // 4. wide: the wall scrolls ever faster, the rain becomes a torrent, the field emerges
    // (in landscape the height decides: a little of the wall over the whole field, which then fills the screen's width,
    // with a strip under the slots for the counter, which sits bottom right on a wide screen). Chosen for the screen's
    // shape when each move starts, and again if the screen turns (see update).
    S.views = (aspect) => (aspect > 1.05
      ? [{ x: 0, y: 1.0, w: 13.8, h: 19.2 }, { x: 0, y: 0.8, w: 12.6, h: 18.6 }]
      : [{ x: 0, y: 2.6, w: 13.8, h: 24 }, { x: 0, y: 2.1, w: 12.6, h: 21.5 }]);
    S.asp = S.cam.aspect;
    S.at(T.pull, () => {
      S.cam.to(S.views(S.cam.aspect)[0], 3.4, ease.io);
      S.later(4.6, () => S.cam.to(S.views(S.cam.aspect)[1], 9, ease.sine));   // a slow push in while the field emerges
      S.anim(2.6, (k) => { S.phys.speed = lerp(1.3, 4.2, k); }, ease.io);
      S.anim(3.2, (k) => { if (B.learn) B.learn.rate = lerp(0.3, 0.018, k); }, ease.out);
    });
    S.at(T.pull, () => { S.tagOn = false; });
    S.at(T.pull + 1.4, () => { S.glowCap = 0.26; });
    S.at(T.pull + 2.5, () => S.anim(0.9, (k) => { S.cntA = k; }, ease.sine));   // the counter, once there is room for it
    // under the torrent the flaps stiffen and then hold still at their learned angles, so the field reads through the hits
    S.at(T.ramp1 - 1.2, () => S.anim(1.4, (k) => B.setTension(lerp(0.5, 1, k)), ease.io, () => B.setHinged(false)));
    S.at(T.ramp1 + 1, () => S.postTo({ trail: 0.3 }, 1.5));

    // 5. the rain thins, the wall fades, the field settles; the question comes back; hold on the whole field
    S.at(T.thin1, () => { B.setHinged(true); B.setTension(0.5); S.postTo({ trail: AF.POST_DEFAULT.trail }, 2); });
    S.at(T.back, () => S.cam.to(stdView(B), 3.2, ease.io));
    S.at(T.line, () => S.anim(1.5, (k) => { L.alpha = k; }, ease.sine));
    S.at(T.back + 1.7, () => S.anim(1.1, (k) => { S.cntA = 1 - k; }, ease.sine));

    B.onHit = (b, c) => {
      if (c.glow > S.glowCap) c.glow = S.glowCap;
      if (S.tagOn && b.tag2) S.tags.set(c.fi, { t0: S.t, a: c.rest, c });
    };
  },
  update(S, t, dt) {
    const W = S.W, B = S.B;
    // the screen turned: the wide views are re-chosen for its new shape (the others are fitted and need nothing)
    if (Math.abs(S.cam.aspect - S.asp) > 1e-3) {
      S.asp = S.cam.aspect;
      const v = S.views(S.asp), t1 = T.pull + 3.4, t2 = T.pull + 4.6, t3 = t2 + 9;
      if (t >= T.pull && t < t2) S.cam.to(v[0], clamp(t1 - t, 0.35, 1.2), ease.out);
      else if (t >= t2 && t < T.back) S.cam.to(v[1], clamp(t3 - t, 0.35, 1.2), ease.out);
    }
    // the wall's scroll speed: still while close up, then growing exponentially, then dying away
    if (t >= T.pull && t < T.thin0) W.v = WALL.V0 * Math.pow(WALL.VMAX / WALL.V0, Math.pow(clamp((t - T.pull) / (T.ramp1 - T.pull)), 1.15));
    else if (t >= T.thin0) {
      const k = clamp((t - T.thin0) / (T.thin1 - T.thin0));
      W.v = WALL.VMAX * Math.pow(WALL.VEND / WALL.VMAX, U.smooth(k));
      W.alpha = 1 - U.smooth((k - 0.15) / 0.85);
      W.pBall = Math.pow(1 - U.smooth(k / 0.85), 0.7);
    }
    updateWall(S, W, B, dt);
    rainFade(S, B);
    for (const [fi, tg] of S.tags) if (t - tg.t0 > 1.9) S.tags.delete(fi);
    // the counter: real balls at first, then a time-lapse that lands on TOTAL
    if (t < T.cnt0) S.cnt = W.read;
    else {
      if (S.cnt1 === undefined) S.cnt1 = Math.max(10, W.read);
      const k = clamp((t - T.cnt0) / (T.cnt1 - T.cnt0));
      S.cnt = k >= 1 ? TOTAL : Math.max(W.read, Math.pow(10, lerp(Math.log10(S.cnt1), Math.log10(TOTAL), Math.pow(k, 2.2))));
    }
  },
  under(S, R) { drawWall(S, R, S.W); },
  draw(S, R) {
    const B = S.B;
    // close up: a flap's value beside it for a moment after each hit
    for (const tg of S.tags.values()) {
      const age = S.t - tg.t0, a = U.smooth(age / 0.12) * (1 - U.smooth((age - 1.1) / 0.7));
      if (a < 0.01) continue;
      const rgb = AF.tiltRGB(tg.a), col = `rgb(${Math.round(lerp(rgb[0], 255, 0.3))},${Math.round(lerp(rgb[1], 244, 0.3))},${Math.round(lerp(rgb[2], 228, 0.3))})`;
      R.text(fmtA(tg.a), tg.c.x + B.hl + 0.05, tg.c.y - 0.05, { font: 'mono', size: 0.15, color: col, alpha: a });
    }
    // the counter, out of the way: bottom centre on a phone, bottom right on a wide screen
    if (S.cntA > 0.003) {
      const portrait = R.W < R.H * 1.05, x = portrait ? R.W / 2 : R.W - 30, al = portrait ? 'center' : 'right', y = R.H - (portrait ? 34 : 30);
      R.screenText(S2_COPY.counter, x, y - 25, { font: 'mono', size: 15, color: AF.COL.mute, align: al, alpha: S.cntA });
      R.screenText(fmtN(S.cnt), x, y, { font: 'mono', size: 27, color: AF.COL.text, align: al, alpha: S.cntA, glow: 0.3 });
    }
  },
});
})();
