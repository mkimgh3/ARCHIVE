// s6 context: each falling ball leaves its flap a little turned; then the conversation grows as a column of
// paragraphs (user turns grey-blue in bubbles, model turns warm white) and every reply re-reads everything: the whole
// column falls through the board as rain and the answer is written below it, round after round, faster and heavier.
//
// This file also defines AF.CTX, the context kit shared by s6, s7 and s8 (loaded in that order): the conversation
// column, words → falling balls, the answer writer, the token counter, dust, slot piles, camera framing.
(() => {
'use strict';
const AF = window.AF, U = AF.util, ST = AF.STORY, COL = AF.COL;
const { clamp, lerp, ease } = U;

// ===================== extra copy (not in story.js) =====================
// slot labels for s6–s8: words of the conversation (all appear in AF.STORY.TURNS). 'brick' and 'base', the words s8's
// fatigued answers repeat, sit side by side at the board's centre, where s8's converged field funnels everything.
const COPY = {
  slots: ['light', 'garden', 'the', 'reading', 'street', 'room', 'and', 'brick', 'base', 'kids', 'tall', 'hall', 'a', 'skin', 'cafe', '.'],
  tokens: 'tokens',          // the token counter by the column: "253 tokens"
  limit: 'CONTEXT LIMIT',    // s7: the mark the wall of text has reached
};

// ===================== the context kit (AF.CTX) =====================
const CTX = (AF.CTX = AF.CTX || {});
CTX.COPY = COPY;
CTX.SLOTS = COPY.slots;
// the conversation's slightly drifted field (s6's end, s7): the trained field plus a small, patchy turn
CTX.DRIFT = AF.FIELD.add(AF.FIELD.trained, AF.FIELD.noise(606, { amp: 0.17, lmin: 1.3, lmax: 3.4 }));
// s8's converged field: one broad funnel toward board-local x c (the line between 'brick' and 'base'). Left of it every
// flap tilts one way (amber → red), right of it the other (cyan → blue), steepest far out, the endless field's outer
// flaps included; never level, so nothing comes to rest on the way down
CTX.funnel = (c = 0) => (u, v, f) => { const d = u - c, s = Math.abs(d) < 0.05 ? (f && f.row % 2 ? 1 : -1) : Math.sign(d); return s * (0.24 + 0.62 * U.smooth(Math.abs(d) / 1.8)); };
CTX.FUNNEL = CTX.funnel(0);
// fatigue creeps in early: by s6's end the conversation's field leans a little toward the funnel (barely visible), by
// s7's end a little more; s8 then lets the balls comb it the rest of the way
CTX.D6 = AF.FIELD.blend(CTX.DRIFT, CTX.FUNNEL, 0.1);
CTX.D7 = AF.FIELD.blend(CTX.DRIFT, CTX.FUNNEL, 0.22);
// the model's default pattern after s8's reset: the trained field's broad shape with a finer, both-colour texture
CTX.FRESH = AF.FIELD.add(AF.FIELD.scale(AF.FIELD.trained, 0.42), AF.FIELD.noise(4242, { amp: 0.74, waves: 22, lmin: 1.1, lmax: 2.4 }));
CTX.USER_RAIN = '#97a3bd';
CTX.AI_RAIN = COL.rain;
// a word's token count (a rough BPE estimate: long words split, punctuation is its own token)
CTX.tokOf = (w) => Math.max(1, Math.round(w.replace(/[^A-Za-z0-9’'-]/g, '').length / 5)) + (/[.,?!:;]$/.test(w) ? 1 : 0);
CTX.norm = (w) => w.toLowerCase().replace(/[^a-z0-9-]/g, '');
CTX.portrait = (S) => S.cam.aspect < 1.05;
// where the column goes: portrait above the board (anchored just above it, growing up like a chat), landscape to the
// left of the board (anchored at the board's top, growing down)
CTX.geom = (S, B) => {
  if (CTX.portrait(S)) return { p: true, size: 0.3, x0: B.left + 0.1, w: B.W - 0.2, anchor: 'bottom', ay: B.top + 0.9 };
  return { p: false, size: 0.31, x0: B.left - 1.4 - 9.2, w: 9.2, anchor: 'top', ay: B.top - 0.25 };
};

const mixCache = new Map();
function mix(a, b, t) {
  t = Math.round(clamp(t) * 20) / 20; if (t <= 0) return a; if (t >= 1) return b;
  const k = a + b + t; let s = mixCache.get(k); if (!s) { s = AF.mixHex(a, b, t); mixCache.set(k, s); } return s;
}
CTX.mix = mix;

// ---------- the conversation column ----------
// Words in world space, laid out per turn (user turns right-aligned in a bubble, model turns full width). Words that
// are not yet `on` take no space, so the column grows line by line as text streams in. Positions ease toward their
// layout targets, so re-layouts (growth, compaction) glide.
class Column {
  constructor(S, B, g) {
    this.S = S; this.B = B; this.lh = 1.42; this.gapK = 1.0; this.userK = 0.8;
    this.turns = []; this.words = []; this.alpha = 1; this.rate = 7; this.height = 0; this.shownH = 0; this.oy = 0; this.oyNow = 0;
    this.setGeom(g || CTX.geom(S, B));
    this.shownH = this.height;
  }
  // a new geometry (also on rotating the screen): every word is placed again, even in a frozen column
  setGeom(g) { this.g = g; Object.assign(this, g); this.mdSize = g.mdSize ?? 0.38; this.layout(true, true); this.shownH = this.height; this.oyNow = this.oy; return this; }
  // who: 'user' | 'ai' | 'ctx' (the compact context: full width, outlined) | 'md' (a markdown file: VT323 lines in a
  // document frame; lines split on '\n'). o: { hidden, title (md) }
  addTurn(who, text, o = {}) {
    const t = { who, i: this.turns.length, words: [], text, alpha: 1, oy: 0, rigid: false, outline: who === 'ctx' ? 1 : 0, title: o.title || '', boxA: 1 };
    let ofs = 0;
    text.split('\n').forEach((line, li) => {
      let first = true;
      for (const s of line.split(' ')) {
        if (!s) { ofs++; continue; }
        const w = { text: s, turn: t, j: t.words.length, who, c0: ofs, c1: ofs + s.length, nl: first && li > 0, mono: who === 'md', on: !o.hidden, gone: false, placed: false,
          x: 0, y: 0, tx: 0, ty: 0, k: o.hidden ? 0 : 1, hl: 0, hlDecay: 1.5, dim: 0, dimT: 0, keep: 0, keepT: 0, fade: 1, fadeT: 1,
          fly: null, fs: 1, tok: CTX.tokOf(s), color: null, glow: 0, ww: 0 };
        first = false;
        t.words.push(w); this.words.push(w); ofs += s.length + 1;
      }
    });
    this.turns.push(t);
    this.layout(!o.hidden);
    return t;
  }
  // the words of turn ti that overlap the substring sub (exact text match)
  find(ti, sub) {
    const t = this.turns[ti]; if (!t) return [];
    const i = t.text.indexOf(sub); if (i < 0) return [];
    return t.words.filter((w) => w.c1 > i && w.c0 < i + sub.length);
  }
  sizeOf(w) { return w.mono ? this.mdSize : this.size; }
  // line breaks come from a turn's full text (so words never reflow as it streams in); only lines holding a visible
  // word take height. User turns are a left-aligned block set against the right edge, like a chat bubble.
  layout(instant = false, force = false) {
    if (this.frozen && !force) return this;
    const s = this.size;
    let y = 0, any = false;
    for (const t of this.turns) {
      const vis = t.words.filter((w) => w.on && !w.gone);
      if (!vis.length) { t.box = null; continue; }
      if (any) y += this.gapK * s;
      any = true;
      const md = t.who === 'md', fs = md ? this.mdSize : s, font = md ? 'mono' : 'sans', wt = md ? 400 : 300;
      const sp = AF.measure(' ', font, wt) * fs, lhW = (md ? 1.3 : this.lh) * fs;
      const docW = md ? Math.min(this.w, 7.9) : 0, padX = md ? 0.38 : 0, padT = md ? 0.95 : 0, padB = md ? 0.34 : 0;
      const maxW = t.who === 'user' ? this.w * this.userK : md ? docW - 2 * padX : this.w, lines = [[]], lw = [0];
      for (const w of t.words) {
        w.ww = AF.measure(w.text, font, wt) * fs;
        const L = lines.length - 1, need = lw[L] + (lines[L].length ? sp : 0) + w.ww;
        if ((w.nl || need > maxW) && lines[L].length) { lines.push([w]); lw.push(w.ww); } else { lines[L].push(w); lw[L] = need; }
      }
      const bw = md ? docW : Math.max(...lw);
      const bx = t.who === 'user' ? this.x0 + this.w - bw : md ? (this.p ? this.x0 + (this.w - docW) / 2 : this.x0) : this.x0;
      let nl = 0;
      lines.forEach((ln) => {
        if (!ln.some((w) => w.on && !w.gone)) return;
        let x = bx + padX; const by = y + padT + fs * 0.82 + nl * lhW; nl++;
        ln.forEach((w, j) => { if (j) x += sp; w.lx = x; w.ly = by; x += w.ww; });
      });
      const h = padT + (nl - 1) * lhW + fs * 1.08 + padB;
      t.box = { y, h, x: bx, w: bw, lines: nl };
      y += h;
    }
    this.height = y;
    const top = (this.anchor === 'top' ? this.ay : this.ay + y) + this.oy;   // oy: the whole column shifted (s7's gather)
    this.top = top; this.bottom = top - y;
    for (const t of this.turns) if (t.box) { t.box.top = top - t.box.y + t.oy; t.box.bot = t.box.top - t.box.h; }
    for (const w of this.words) {
      if (!w.on || w.gone) continue;
      w.tx = w.lx; w.ty = top - w.ly + w.turn.oy;
      if (instant || !w.placed) { if (!w.fly) { w.x = w.tx; w.y = w.ty; } w.placed = true; }
    }
    return this;
  }
  snap() { this.layout(true, true); for (const w of this.words) { w.x = w.tx; w.y = w.ty; w.fly = null; w.tw = null; w.k = w.on ? 1 : 0; w.hl = 0; w.dim = w.dimT; w.keep = w.keepT; w.fade = w.fadeT; } this.shownH = this.height; this.oyNow = this.oy; return this; }
  // world y of the column's top / bottom edge as drawn now (eased)
  get topNow() { return (this.anchor === 'top' ? this.ay : this.ay + this.shownH) + this.oyNow; }
  get bottomNow() { return (this.anchor === 'top' ? this.ay - this.shownH : this.ay) + this.oyNow; }
  // move words to their places one after another (o: { stagger, dur }), each on its own eased path: fewer in flight at
  // once than with the column's usual easing, so they don't pile up on each other on the way
  glide(words, o = {}) { const st = o.stagger ?? 0.04, d = o.dur ?? 0.5; words.forEach((w, i) => { w.tw = { x0: w.x, y0: w.y, t: -i * st, dur: d }; }); return this; }
  reveal(w, o = {}) {
    if (w.on) return w;
    w.on = true; w.k = o.instant ? 1 : 0; w.placed = false;
    if (o.from) { w.fly = { fx: o.from.x, fy: o.from.y, fs: o.fs ?? 1.6, t: -(o.delay ?? 0), dur: o.dur ?? 0.9, arc: o.arc ?? 0.6 }; w.x = o.from.x; w.y = o.from.y; w.k = 1; }
    this.layout();
    if (o.hl) w.hl = o.hl;
    return w;
  }
  clear() { this.turns.length = 0; this.words.length = 0; this.frozen = false; this.layout(true); this.shownH = 0; return this; }
  tokens() { let n = 0; for (const w of this.words) if (w.on && !w.gone) n += w.tok * clamp(w.fade * 1.2) * clamp(w.turn.alpha * 1.5); return n; }
  update(dt) {
    const k = 1 - Math.exp(-this.rate * dt), kd = Math.min(1, dt * 5);
    for (const w of this.words) {
      if (w.fly) {
        const f = w.fly; f.t += dt;
        if (f.t >= 0) { const e = ease.io(clamp(f.t / f.dur)); w.x = lerp(f.fx, w.tx, e) + Math.sin(e * Math.PI) * f.arc; w.y = lerp(f.fy, w.ty, e); w.fs = lerp(f.fs, 1, e); }
        if (f.t >= f.dur) { w.fly = null; w.x = w.tx; w.y = w.ty; w.fs = 1; w.hl = Math.max(w.hl, 0.9); }
      } else if (w.turn.rigid) { w.x = w.tx; w.y = w.ty; }
      else if (w.tw) {
        const g = w.tw; g.t += dt;
        if (g.t >= 0) { const e = ease.io(clamp(g.t / g.dur)); w.x = lerp(g.x0, w.tx, e); w.y = lerp(g.y0, w.ty, e); }
        if (g.t >= g.dur) { w.tw = null; w.x = w.tx; w.y = w.ty; }
      } else { w.x += (w.tx - w.x) * k; w.y += (w.ty - w.y) * k; }
      if (w.on && w.k < 1) w.k = Math.min(1, w.k + dt / 0.32);
      if (w.hl > 0) w.hl = Math.max(0, w.hl - dt * w.hlDecay);
      w.dim += (w.dimT - w.dim) * kd; w.keep += (w.keepT - w.keep) * kd; w.fade += (w.fadeT - w.fade) * Math.min(1, dt * 7);
    }
    this.shownH += (this.height - this.shownH) * k; this.oyNow += (this.oy - this.oyNow) * k;
  }
  wordAlpha(w) { if (!w.on) return 0; if (w.fly && w.fly.t < 0) return 0; return this.alpha * w.turn.alpha * (w.fly ? 1 : ease.out(w.k)) * w.fade * (1 - 0.62 * w.dim); }
  // current bounds of a turn's visible words (world): { x0, x1, y0 (lowest baseline), y1 (highest baseline), a }
  bounds(t) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, a = 0;
    for (const w of t.words) { const al = this.wordAlpha(w); if (al < 0.02 || w.fly || w.gone) continue; a = Math.max(a, al); x0 = Math.min(x0, w.x); x1 = Math.max(x1, w.x + w.ww); y0 = Math.min(y0, w.y); y1 = Math.max(y1, w.y); }
    return a < 0.02 ? null : { x0, x1, y0, y1, a };
  }
  draw(R) {
    if (this.alpha <= 0.003) return;
    const c = R.ctx, ppu = R.ppu, s = this.size, v = R.view;
    const rrect = (X0, Y0, W, H, r) => { c.beginPath(); if (c.roundRect) c.roundRect(X0, Y0, W, H, r); else c.rect(X0, Y0, W, H); };
    // frames: user bubbles, the compact block's outline, the markdown document
    c.save(); c.lineWidth = Math.max(1, 0.022 * ppu);
    for (const t of this.turns) {
      if (t.who === 'ai') continue;
      if (t.who === 'md') {
        const bx = t.box; if (!bx) continue;
        let a = 0; for (const w of t.words) a = Math.max(a, this.wordAlpha(w) / Math.max(0.05, w.fade));
        a *= this.alpha * t.alpha * t.boxA; if (a < 0.02) continue;
        // the frame rides with the words (current position of the first word, offset as in the layout)
        const w0 = t.words.find((w) => w.on && !w.gone), y0 = w0 ? w0.y - (w0.ty - bx.top) : bx.top;
        const X0 = R.X(bx.x), Y0 = R.Y(y0), W = bx.w * ppu, H = bx.h * ppu, ear = 0.42 * ppu;
        c.globalAlpha = a; c.strokeStyle = 'rgba(255,226,186,0.85)'; c.fillStyle = 'rgba(255,214,160,0.05)';
        c.lineWidth = Math.max(1.2, 0.03 * ppu);
        c.beginPath(); c.moveTo(X0, Y0); c.lineTo(X0 + W - ear, Y0); c.lineTo(X0 + W, Y0 + ear); c.lineTo(X0 + W, Y0 + H); c.lineTo(X0, Y0 + H); c.closePath(); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(X0 + W - ear, Y0); c.lineTo(X0 + W - ear, Y0 + ear); c.lineTo(X0 + W, Y0 + ear); c.stroke();
        c.globalAlpha = a * 0.5; c.beginPath(); c.moveTo(X0 + 0.25 * ppu, Y0 + 0.74 * ppu); c.lineTo(X0 + W - 0.25 * ppu, Y0 + 0.74 * ppu); c.stroke();
        c.restore(); c.save();
        if (t.title) R.screenText(t.title, X0 + 0.36 * ppu, Y0 + 0.54 * ppu, { font: 'mono', size: 0.42 * ppu, color: '#fff0d8', alpha: a, glow: 0.8 });
        c.lineWidth = Math.max(1, 0.022 * ppu);
        continue;
      }
      const b = this.bounds(t); if (!b) continue;
      const pad = s * 0.42, X0 = R.X(b.x0 - pad), X1 = R.X(b.x1 + pad), Y0 = R.Y(b.y1 + s * 0.78 + pad * 0.7), Y1 = R.Y(b.y0 - s * 0.26 - pad * 0.7);
      if (t.who === 'user') {
        c.globalAlpha = b.a * 0.5 * t.boxA; c.strokeStyle = 'rgba(170,180,200,0.55)'; c.fillStyle = 'rgba(170,180,200,0.06)';
        rrect(X0, Y0, X1 - X0, Y1 - Y0, Math.min(s * 0.7 * ppu, (Y1 - Y0) / 2)); c.fill(); c.stroke();
      } else if (t.who === 'ctx' && t.outline > 0.01) {
        c.globalAlpha = b.a * t.outline * 0.6 * t.boxA; c.strokeStyle = 'rgba(255,214,160,0.7)'; c.fillStyle = 'rgba(255,214,160,0.045)';
        rrect(X0 - 0.1 * ppu, Y0 - 0.06 * ppu, X1 - X0 + 0.2 * ppu, Y1 - Y0 + 0.12 * ppu, 0.12 * ppu); c.fill(); c.stroke();
      }
    }
    c.restore();
    // kept words (s7): a soft highlighter band behind them
    let anyKeep = false;
    for (const w of this.words) if (w.keep > 0.02 && w.on) { anyKeep = true; break; }
    if (anyKeep) {
      c.save(); c.fillStyle = 'rgba(255,200,130,1)';
      for (const w of this.words) {
        if (w.keep < 0.02 || !w.on) continue;
        c.globalAlpha = 0.17 * w.keep * this.alpha * w.fade * (w.tw && w.tw.t >= 0 ? 0.15 : 1);
        const X0 = R.X(w.x - s * 0.18), X1 = R.X(w.x + w.ww + s * 0.18), Y0 = R.Y(w.y + s * 0.86), Y1 = R.Y(w.y - s * 0.3);
        c.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
      }
      c.restore();
    }
    // the words, one font set per size
    c.save(); c.textBaseline = 'alphabetic'; c.textAlign = 'left';
    let cur = ''; const glows = [];
    const setFont = (w, px) => { const f = w.mono ? `400 ${px.toFixed(2)}px ${AF.FONTS.mono}` : `300 ${px.toFixed(2)}px ${AF.FONTS.sans}`; if (f !== cur) { c.font = f; cur = f; } };
    for (const w of this.words) {
      const al = this.wordAlpha(w); if (al < 0.01) continue;
      if (w.x > v.x1 + 1 || w.x + w.ww < v.x0 - 1 || w.y > v.y1 + 1 || w.y < v.y0 - 1) continue;
      const ws = this.sizeOf(w), px = ws * w.fs * ppu; if (px < 1.2) continue;
      setFont(w, px);
      const base = w.color || (w.who === 'user' ? COL.user : w.who === 'md' ? '#f6e9d4' : COL.textSoft);
      let col = base;
      if (w.dim > 0.02) col = mix(col, COL.draft, w.dim);
      const lift = Math.max(w.hl, w.keep);
      if (lift > 0.02) col = mix(col, '#fff6ea', Math.min(1, lift * 1.1));
      const rise = w.fly ? 0 : (1 - ease.out(w.k)) * ws * 0.4;
      const sx = R.X(w.x), sy = R.Y(w.y - rise);
      c.globalAlpha = clamp(al); c.fillStyle = col; c.fillText(w.text, sx, sy);
      const g = Math.max(w.hl * 0.9, w.keep * 0.8, w.glow) * (w.tw && w.tw.t >= 0 ? 0.25 : 1);
      if (g > 0.04) glows.push(w, sx, sy, px, al * g, col);
    }
    if (glows.length && R.gl) {
      c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < glows.length; i += 6) {
        setFont(glows[i], glows[i + 3]);
        c.globalAlpha = clamp(glows[i + 4] * 0.55); c.fillStyle = glows[i + 5]; c.fillText(glows[i].text, glows[i + 1], glows[i + 2]);
      }
    }
    c.restore();
  }
}
CTX.Column = Column;
CTX.wallHeight = (S, B, g, turns = ST.TURNS) => { const c = new Column(S, B, g); for (const t of turns) c.addTurn(t.who, t.text); return c.height; };

// ---------- kit state on S ----------
CTX.init = (S) => {
  if (S.kit) return S.kit;
  S.kit = { fliers: [], sweeps: [], writers: [], dust: [], piles: null, ghosts: new Map(), ghostA: 1, ghost: false, nudge: 0, nudgeAll: false,
    col: null, B: null, follow: false, camFn: null, camRate: 2.2, count: 0, countShown: 0, counterA: 0, counterCol: COL.sub, round: 0, onLand: [], mode: null, scrimA: 1, sag: 0.0015 };
  return S.kit;
};
// plastic flaps (s6–s8): stiff and critically damped (the engine's spring is w += (-K(a - rest) - C w) dt, so critical
// is C = 2√K), so a hit makes no visible swing; what a hit does instead is a small lasting step (K.nudge, below)
CTX.plastic = (B, t = 0.85, zeta = 1.05) => { B.setTension(t); for (const f of B.flaps) f.c.C = 2 * zeta * Math.sqrt(f.c.K); return B; };
// take over a board: the kit's landing and hit hooks, plastic flaps
CTX.adopt = (S, B) => {
  const K = CTX.init(S); K.B = B;
  B.setHinged(true); CTX.plastic(B); B.nudge = 0; B.memory = 0;
  B.onHit = (b, c, vn, rn) => {
    if (!rn) return;
    // a ball or token sitting on a near-level flap presses that side down a hair, for good: the flap gives and the
    // ball rolls on (plastic flaps never hold a ball still)
    if (vn < 0.35) { if (K.sag && Math.abs(c.a) < 0.3) { const st = -Math.sign(rn) * K.sag; c.rest = clamp(c.rest + st, -AF.TILT, AF.TILT); c.a = clamp(c.a + st, -AF.TILT, AF.TILT); } return; }
    if (!K.nudge || (b.kind === 0 && !K.nudgeAll) || b._nc === c) return;
    b._nc = c;
    if (K.ghost && !K.ghosts.has(c)) K.ghosts.set(c, c.rest);
    // the lasting step: the flap's rest and its angle both move the way the hit pushed it, and stay there
    const step = -Math.sign(rn) * K.nudge * clamp(vn / 2.2, 0.45, 1);
    c.rest = clamp(c.rest + step, -AF.TILT, AF.TILT); c.a = clamp(c.a + step, -AF.TILT, AF.TILT);
  };
  B.onLand = (b, k) => CTX.landed(S, b, k);
  return B;
};
// a ball has reached its slot (counted once: the engine's slot callback, or touching a pile above the slot's top)
CTX.landed = (S, b, k) => {
  const K = S.kit; if (b._counted) return; b._counted = true;
  for (const f of K.onLand) f(b, k);
  for (const W of K.writers) if (b.round !== undefined && b.round === W.round) { W.landed++; W.lastK = k; if (W.t0 === null) W.t0 = S.t; }
};
// the standard story board for these scenes
CTX.board = (S, field = CTX.DRIFT, slots = CTX.SLOTS) => {
  const B = S.board(Object.assign({ x: 0, y: 0, slots, field, tension: 0.5 }, ST.BOARD));
  return CTX.adopt(S, B);
};
// a camera target framing the column and the board (portrait: column above; landscape: column left)
CTX.cam = (S, B, col, o = {}) => {
  const h = o.h ?? col.height;
  if (col.p) {
    const top = Math.max(B.top + 1.2, col.ay + h + 1.35), bot = B.bottom - 0.6;
    return { x: 0, y: (top + bot) / 2, w: 11, h: top - bot };
  }
  // landscape: the column stays near the left edge; any width the screen has to spare goes to the right, where the
  // endless field runs on out of the frame
  const left = col.x0 - 0.8, right = B.right + 0.8, top = Math.max(B.top + 1.0, col.ay + 1.25), bot = Math.min(B.bottom, col.ay - h) - 0.75;
  const vh = top - bot, vw = Math.max(right - left, vh * (S.cam.aspect || 1.6));
  return { x: left + vw / 2, y: (top + bot) / 2, w: vw, h: vh };
};
// landscape: the column sits over the endless field's left side, so a dark scrim (full height, soft right edge) lies
// under it; the field comes back up just before the board
CTX.scrim = (S, R) => {
  const K = S.kit, col = K.col, B = K.B; if (!col || !B || col.p || K.scrimA < 0.01) return;
  const c = R.ctx, ppu = R.ppu, A = 'rgba(0,0,0,0.94)', Z = 'rgba(0,0,0,0)', soft = 1.1 * ppu;
  const x1 = R.X(col.x0 + col.w + 0.3), x2 = Math.min(R.X(B.left - 0.05), x1 + soft), sw = Math.max(1, x2 - x1);
  const yb = R.Y((K.scrimY ?? CTX.scrimTarget(S)) - (K.scrimPad ?? 0.7)), y2 = yb + soft;
  c.save(); c.globalAlpha = K.scrimA;
  c.fillStyle = A; c.fillRect(0, 0, x1, yb);
  let g = c.createLinearGradient(x1, 0, x1 + sw, 0); g.addColorStop(0, A); g.addColorStop(1, Z); c.fillStyle = g; c.fillRect(x1, 0, sw, yb);
  g = c.createLinearGradient(0, yb, 0, y2); g.addColorStop(0, A); g.addColorStop(1, Z); c.fillStyle = g; c.fillRect(0, yb, x1, soft);
  g = c.createRadialGradient(x1, yb, 0, x1, yb, Math.min(sw, soft)); g.addColorStop(0, A); g.addColorStop(1, Z); c.fillStyle = g; c.fillRect(x1, yb, Math.min(sw, soft), soft);
  c.restore();
};

// where the scrim's lower edge wants to be (world y): under the column, or K.scrimTo (s7 holds it under the whole wall)
CTX.scrimTarget = (S) => { const K = S.kit, col = K.col; return K.scrimTo ?? Math.min(col.bottom, col.bottomNow); };

// ---------- words → balls ----------
// a dot that travels from a word to the board's release line, then becomes a rain ball there
CTX.flier = (S, o) => {
  const K = S.kit, f = { ...o, t: -(o.delay || 0), x: o.x0, y: o.y0 };
  if (f.cx === undefined) { f.cx = (o.x0 + o.x1) / 2; f.cy = (o.y0 + o.y1) / 2; }
  K.fliers.push(f); return f;
};
// drop word w: one ball per token, from the word's letters to the top of the board
CTX.dropWord = (S, w, o = {}) => {
  const K = S.kit, col = K.col, B = K.B, s = col.size;
  const n = w.tok * (o.mult ?? 1);   // o.mult: more than one ball per token (s8's markdown, for a visible spread)
  for (let q = 0; q < n; q++) {
    const sx = w.x + (w.ww * (q + 0.5)) / n, sy = w.y + s * 0.32;
    const ey = B.spawnY + S.rand(-0.15, 0.3);
    let ex, cx, cy, dur, fall;
    const tx = o.toX ? o.toX(w, q) : null;
    if (col.p) { ex = clamp(tx ?? sx + S.rand(-0.12, 0.12), B.left + 0.22, B.right - 0.22); cx = (sx + ex) / 2; cy = (sy + ey) / 2; dur = 0.3 + 0.05 * Math.hypot(sy - ey, ex - sx); fall = true; }
    else {
      ex = tx ?? B.left + 0.3 + clamp((sx - col.x0) / col.w) * (B.W - 0.6) + S.rand(-0.2, 0.2); ex = clamp(ex, B.left + 0.22, B.right - 0.22);
      // a low toss: the arc's control point stays under the top of the frame
      cx = (sx + ex) / 2; cy = Math.min(B.top + 1.35, Math.max(sy, ey) + 0.9); dur = 0.62 + 0.025 * Math.hypot(ex - sx, ey - sy); fall = false;
    }
    CTX.flier(S, { x0: sx, y0: sy, x1: ex, y1: ey, cx, cy, dur: dur * (o.durK ?? 1), fall, delay: (o.delay ?? 0) + q * 0.035,
      color: o.color || (w.who === 'user' ? CTX.USER_RAIN : CTX.AI_RAIN), r: B.rainR, ball: { round: o.round, who: w.who, ...(o.ball || {}) }, done: o.onBall });
  }
};
// read a list of words from first to last over dur: each lights up and drops its tokens
CTX.sweep = (S, words, dur, o = {}) => { const sw = { words, dur, t: -(o.delay || 0), i: 0, o, done: false }; S.kit.sweeps.push(sw); return sw; };
// write a turn's words as the round's balls land (fraction landed of `total`), finishing by `deadline` regardless
CTX.writer = (S, turn, o) => {
  const W = { turn, n: turn.words.length, i: 0, landed: 0, total: Math.max(1, o.total), round: o.round, t0: null, gap: 0, lastK: null,
    start: S.t, deadline: o.deadline, fly: !!o.fly, rate: o.rate ?? 24, frac: o.frac ?? 0.75, done: false, onDone: o.done, onWord: o.onWord };
  S.kit.writers.push(W); return W;
};
// type a turn in, word by word, over dur
CTX.type = (S, turn, dur, o = {}) => {
  const K = S.kit, n = turn.words.length;
  turn.words.forEach((w, j) => S.at(S.t + (dur * j) / Math.max(1, n), () => { K.col.reveal(w); if (o.hl) w.hl = o.hl; }));
};
// crumble a word into dust: little dots from its letters that drift down and fade
CTX.crumble = (S, w, o = {}) => {
  const K = S.kit, s = K.col.size, n = Math.max(3, Math.round(w.text.length * (o.k ?? 0.9)));
  const color = w.color || (w.who === 'user' ? COL.user : COL.textSoft);
  for (let i = 0; i < n; i++) {
    K.dust.push({ x: w.x + S.rng() * w.ww, y: w.y + S.rng() * s * 0.7, vx: S.rand(-0.25, 0.25) + (o.vx ?? 0), vy: S.rand(-0.1, 0.35), g: o.g ?? 2.6, life: S.rand(0.7, 1.3) * (o.life ?? 1), t: 0, r: s * S.rand(0.05, 0.1), color });
  }
  w.gone = true; w.fadeT = 0; w.fade = 0;
};
// slot piles (s8): a ball that reaches the top of its slot's pile becomes a dot there (kept here, not in the physics,
// so they're cheap). Slots in o.heap overflow: once full, the pile spills over the dividers as a mound.
CTX.piles = (S, B, o = {}) => {
  const K = S.kit, r = o.r ?? B.rainR * 1.05;
  const per = Math.max(2, Math.floor((B.bw - 0.04) / (2 * r))), rowsIn = Math.max(1, Math.floor((B.slotH - 0.06) / (1.78 * r)));
  const heapW = [per + 8, per + 6, per + 5, per + 4, per + 3, per + 2, per + 1, per, per - 1, per - 2].filter((w) => w > 0);
  K.piles = { B, r, per, rowsIn, capIn: per * rowsIn, heap: new Set(o.heap || []), heapW, n: new Array(B.nb).fill(0), dots: [], old: [], oldA: 1, alpha: 1 };
  return K.piles;
};
CTX.pileCap = (P, k) => P.capIn + (P.heap.has(k) ? P.heapW.reduce((a, w) => a + w, 0) : 0);
// where dot i of slot k sits: rows in the slot, then the mound's rows above the slot's top (narrowing upward)
CTX.pilePos = (P, k, i) => {
  const B = P.B, r = P.r, per = P.per;
  if (i < P.capIn) {
    const row = Math.floor(i / per), c = i % per, x0 = B.left + k * B.bw + (B.bw - per * 2 * r) / 2 + r + (row % 2 ? r * 0.5 : 0);
    return { x: Math.min(B.left + (k + 1) * B.bw - r - 0.01, x0 + c * 2 * r), y: B.bottom + r + 0.02 + row * r * 1.78 };
  }
  let j = i - P.capIn, h = 0;
  while (h < P.heapW.length - 1 && j >= P.heapW[h]) { j -= P.heapW[h]; h++; }
  const w = P.heapW[h];
  return { x: B.binX(k) + (j - (w - 1) / 2) * 2 * r + (h % 2 ? r * 0.5 : 0), y: B.bottom + r + 0.02 + (P.rowsIn + h) * r * 1.78 };
};
CTX.pileTop = (P, k) => (P.n[k] ? CTX.pilePos(P, k, P.n[k] - 1).y + P.r : P.B.bottom + 0.03);   // empty: the floor (it has thickness)
CTX.pileAdd = (S, k, b) => {
  const P = S.kit.piles; if (!P) return false;
  if (P.n[k] >= CTX.pileCap(P, k)) return false;
  const p = CTX.pilePos(P, k, P.n[k]++);
  P.dots.push({ k, x: b ? b.x : p.x, y: b ? b.y : p.y, tx: p.x, ty: p.y, color: (b && b.color) || COL.rain, t: b ? 0 : 1 });
  return true;
};
// a full pile takes one more ball onto its top row (the dot settles over one already there; the count stays)
CTX.pileAbsorb = (S, k, b) => {
  const P = S.kit.piles; if (!P || !b) return false;
  const cap = CTX.pileCap(P, k); if (P.n[k] < cap) return CTX.pileAdd(S, k, b);
  const top = P.heap.has(k) ? P.heapW[P.heapW.length - 1] : P.per, p = CTX.pilePos(P, k, cap - 1 - Math.floor(S.rng() * top));
  P.dots.push({ k, x: b.x, y: b.y, tx: p.x, ty: p.y, color: b.color || COL.rain, t: 0 });
  return true;
};
// the piles go cold (a new chat): they stay as dim grey remnants (fade them with P.oldA); new dots start from the floor
CTX.pileCool = (S, color = '#5a6270') => {
  const P = S.kit.piles; if (!P) return;
  for (const d of P.dots) { d.color = color; d.x = d.tx; d.y = d.ty; d.t = 1; P.old.push(d); }
  P.dots = []; P.n.fill(0); P.oldA = 1;
};
// pile dots for given counts at once (used by AF.ends rebuilds)
CTX.pileFill = (S, counts, color) => { counts.forEach((n, k) => { for (let i = 0; i < n; i++) CTX.pileAdd(S, k, null); }); const P = S.kit.piles; for (const d of P.dots) if (color) d.color = color; };

// ---------- per step ----------
CTX.update = (S, dt) => {
  const K = S.kit; if (!K) return;
  const B = K.B, col = K.col;
  // window changed shape (portrait ↔ landscape): lay the column out again and re-frame
  if (col && B && CTX.portrait(S) !== col.p) { col.setGeom(CTX.geom(S, B)); if (K.onGeom) K.onGeom(); col.snap(); if (K.follow && K.camFn && !S.cam.tw) S.cam.set(K.camFn()); }
  if (col) col.update(dt);
  // sweeps
  for (const sw of K.sweeps) {
    if (sw.done) continue;
    sw.t += dt; if (sw.t < 0) continue;
    const n = sw.words.length, upto = Math.min(n, Math.floor((sw.t / sw.dur) * n) + 1);
    while (sw.i < upto) {
      const w = sw.words[sw.i++]; if (!w.on || w.gone) continue;
      w.hl = Math.max(w.hl, sw.o.hl ?? 1); w.hlDecay = sw.o.hlDecay ?? 1.4;
      if (sw.o.drop !== false) CTX.dropWord(S, w, sw.o);
      if (sw.o.onWord) sw.o.onWord(w);
    }
    if (sw.i >= n) { sw.done = true; if (sw.o.done) sw.o.done(); }
  }
  K.sweeps = K.sweeps.filter((sw) => !sw.done);
  // fliers
  if (K.fliers.length) {
    for (const f of K.fliers) {
      f.t += dt; if (f.t < 0) continue;
      // a drop starts from rest and speeds up (k²); a toss starts gently and keeps its speed to the end (never a stop)
      const k = clamp(f.t / f.dur), e = f.fall ? k * k : 0.4 * k + 0.6 * k * k, m = 1 - e;
      f.x = m * m * f.x0 + 2 * m * e * f.cx + e * e * f.x1; f.y = m * m * f.y0 + 2 * m * e * f.cy + e * e * f.y1;
      if (k >= 1) {
        f.dead = true;
        // the ball carries on at the flier's arrival velocity (world units per second → physics units), so no hitch
        const de = (f.fall ? 2 : 1.6) / f.dur / S.phys.speed;
        let vx = 2 * (f.x1 - f.cx) * de, vy = 2 * (f.y1 - f.cy) * de; const vm = Math.hypot(vx, vy); if (vm > 7) { vx *= 7 / vm; vy *= 7 / vm; }
        const b = S.phys.ball({ x: f.x1, y: f.y1, vx: vx + S.rand(-0.15, 0.15), vy: Math.min(vy, -0.4), r: f.r, color: f.color, bornT: S.t, ...f.ball });
        if (f.done) f.done(b);
      }
    }
    K.fliers = K.fliers.filter((f) => !f.dead);
  }
  // the odd ball that comes to rest on a flap short of the slots shrinks away quietly (never a sudden kick)
  K.watch = (K.watch || 0) + dt;
  if (K.watch > 0.4) {
    K.watch = 0;
    for (const b of S.phys.balls) {
      if (b.bornT === undefined || b.landed || b._counted || !b.alive || b.fadeOut) continue;
      const moved = b._wx === undefined ? 1 : Math.hypot(b.x - b._wx, b.y - b._wy);
      if ((moved < 0.16 && S.t - b.bornT > 1.2) || S.t - b.bornT > 10) b.fadeOut = true;
      b._wx = b.x; b._wy = b.y;
    }
  }
  for (const b of S.phys.balls) if (b.fadeOut && b.alive) { b.scale = (b.scale ?? 1) - dt * 2.8; if (b.scale <= 0.08) b.alive = false; }
  // piles: a ball that touches the top of its slot's pile becomes the next dot of it
  const P = K.piles;
  if (P) for (const b of S.phys.balls) {
    if (!b.pile || !b.alive || b.fadeOut || b.y > P.B.slotTop + 1.3) continue;
    if (b.x < P.B.left || b.x > P.B.right) { if (b.landed) b.fadeOut = true; continue; }   // a stray in a filler slot
    const k = P.B.binOf(b.x);
    if (b.y - b.r <= CTX.pileTop(P, k) + 0.03) {
      CTX.landed(S, b, k);
      // a full pile spills: the ball rolls off onto the next pile on its side (or the other), else it fades on top
      const sd = b.x < P.B.binX(k) ? -1 : 1;
      let ok = CTX.pileAdd(S, k, b);
      for (const kk of [k + sd, k - sd]) if (!ok && kk >= 0 && kk < P.B.nb) ok = CTX.pileAdd(S, kk, b);
      if (!ok) ok = CTX.pileAbsorb(S, k, b);   // a full mound takes it onto its top (no ball ever just vanishes)
      if (ok) b.alive = false; else b.fadeOut = true;
    }
  }
  // writers
  for (const W of K.writers) {
    if (W.done) continue;
    const span = Math.max(0.3, W.deadline - (W.t0 ?? W.start));
    let want = W.t0 === null ? 0 : W.n * Math.max(W.landed / (W.frac * W.total), (S.t - W.t0) / span);
    if (S.t >= W.deadline) want = W.n;
    want = Math.min(W.n, Math.floor(want + 1e-6));
    W.gap -= dt;
    while (W.i < want && W.gap <= 0) {
      const w = W.turn.words[W.i++];
      if (W.fly && W.lastK !== null && B) col.reveal(w, { from: { x: B.binX(W.lastK) - w.ww * 0.3, y: B.bottom + B.slotH * 0.55 }, dur: 0.85 });
      else col.reveal(w, { hl: 0.7 });
      if (W.onWord) W.onWord(w);
      W.gap += 1 / W.rate;
    }
    if (W.gap < 0) W.gap = 0;
    if (W.i >= W.n) { W.done = true; if (W.onDone) W.onDone(); }
  }
  K.writers = K.writers.filter((W) => !W.done);
  // dust
  if (K.dust.length) {
    for (const d of K.dust) { d.t += dt; d.vy -= d.g * dt; d.vx *= 1 - Math.min(1, dt * 0.8); d.x += d.vx * dt; d.y += d.vy * dt; }
    K.dust = K.dust.filter((d) => d.t < d.life);
  }
  // piles: new dots settle into place
  if (K.piles) for (const d of K.piles.dots) if (d.t < 1) { d.t = Math.min(1, d.t + dt * 3); const e = ease.out(d.t); d.x = lerp(d.x, d.tx, e); d.y = lerp(d.y, d.ty, e); }
  // the landscape scrim's lower edge follows the column, gently
  if (col && !col.p) { const tg = CTX.scrimTarget(S); K.scrimY = K.scrimY === undefined ? tg : K.scrimY + (tg - K.scrimY) * Math.min(1, dt * 2.5); if (Math.abs(K.scrimY - tg) < 1e-4) K.scrimY = tg; }
  // token counter eases toward the column's size
  if (col) { K.count = K.countMono ? Math.min(K.countMono, col.tokens()) : col.tokens(); if (K.countMono) K.countMono = K.count; K.countShown += (K.count - K.countShown) * Math.min(1, dt * 7); if (Math.abs(K.count - K.countShown) < 0.5) K.countShown = K.count; }
  // camera follows the column's growth
  if (K.follow && K.camFn && !S.cam.tw) {
    const tg = K.camFn(), cam = S.cam, ks = 1 - Math.exp(-K.camRate * dt), sp = cam.spanOf(tg);
    cam.fit = null; cam.x += (tg.x - cam.x) * ks; cam.y += (tg.y - cam.y) * ks; cam.span = Math.exp(lerp(Math.log(cam.span), Math.log(sp), ks));
  }
};

// ---------- drawing ----------
// drawn before the boards (scenes call it from under()): slot piles, so the slot labels stay on top of them
CTX.under = (S, R) => {
  const K = S.kit; if (!K) return;
  const c = R.ctx, ppu = R.ppu;
  // piles: the cold remnants of an old chat, then the live ones
  const P = K.piles;
  if (P) {
    const r = Math.max(0.8, P.r * ppu * 0.92);
    const layer = (dots, a) => {
      if (!dots.length || a < 0.01) return;
      const groups = new Map();
      for (const d of dots) { let g = groups.get(d.color); if (!g) groups.set(d.color, (g = [])); g.push(d); }
      c.save(); c.globalAlpha = a;
      groups.forEach((g, color) => { c.fillStyle = color; c.beginPath(); for (const d of g) { const sx = R.X(d.x), sy = R.Y(d.y); c.moveTo(sx + r, sy); c.arc(sx, sy, r, 0, U.TAU); } c.fill(); });
      c.restore();
    };
    layer(P.old, 0.6 * P.oldA);
    layer(P.dots, 0.78 * P.alpha);
  }
};

CTX.draw = (S, R) => {
  const K = S.kit; if (!K) return;
  const c = R.ctx, ppu = R.ppu;
  // ghosts of the flaps' first angles (close-ups): a thin dim stroke where each hit flap used to point
  if (K.ghosts.size && K.ghostA > 0.01 && K.B) {
    const B = K.B, hl = B.hl;
    c.save(); c.lineCap = 'round'; c.strokeStyle = '#efe4d2'; c.lineWidth = Math.max(1, B.fh * 0.8 * ppu); c.globalAlpha = 0.6 * K.ghostA; c.setLineDash([Math.max(1.5, 0.028 * ppu), Math.max(1.5, 0.026 * ppu)]);
    c.beginPath();
    K.ghosts.forEach((a0, fc) => { const co = Math.cos(a0) * hl * 1.3, si = Math.sin(a0) * hl * 1.3; c.moveTo(R.X(fc.x - co), R.Y(fc.y - si)); c.lineTo(R.X(fc.x + co), R.Y(fc.y + si)); });
    c.stroke(); c.setLineDash([]);
    // the turn itself: a short arc from the old angle to the new
    c.globalAlpha = 0.5 * K.ghostA; c.strokeStyle = '#fff0dc'; c.lineWidth = Math.max(1, 0.012 * ppu); c.beginPath();
    K.ghosts.forEach((a0, fc) => { if (Math.abs(fc.rest - a0) < 0.01) return; const r = hl * 1.25 * ppu, sx = R.X(fc.x), sy = R.Y(fc.y); const A0 = -a0, A1 = -fc.rest; c.moveTo(sx + Math.cos(A0) * r, sy + Math.sin(A0) * r); c.arc(sx, sy, r, A0, A1, A1 < A0); });
    c.stroke(); c.restore();
  }
  CTX.scrim(S, R);
  if (K.col) K.col.draw(R);
  // fliers and dust
  if (K.fliers.length || K.dust.length) {
    const groups = new Map();
    for (const f of K.fliers) { if (f.t < 0) continue; let g = groups.get(f.color); if (!g) groups.set(f.color, (g = [])); g.push(f.x, f.y, f.r, 1); }
    for (const d of K.dust) { let g = groups.get(d.color); if (!g) groups.set(d.color, (g = [])); g.push(d.x, d.y, d.r, 1 - d.t / d.life); }
    c.save();
    groups.forEach((g, color) => {
      c.fillStyle = color;
      // two alpha bands keep it to a couple of paths per colour
      for (const band of [0, 1]) {
        c.globalAlpha = band ? 0.85 : 0.4; c.beginPath(); let any = false;
        for (let i = 0; i < g.length; i += 4) { const a = g[i + 3]; if ((a > 0.5) !== !!band) continue; const sx = R.X(g[i]), sy = R.Y(g[i + 1]), r = Math.max(0.7, g[i + 2] * ppu); c.moveTo(sx + r, sy); c.arc(sx, sy, r, 0, U.TAU); any = true; }
        if (any) c.fill();
      }
    });
    c.restore();
  }
  // token counter: VT323 at the column's top-left
  if (K.col && K.counterA > 0.01) {
    const col = K.col, n = Math.round(K.countShown);
    const y = col.anchor === 'top' ? col.ay + 0.42 : col.topNow + 0.4;
    R.text(`${n} ${COPY.tokens}`, col.x0, y, { font: 'mono', size: 0.4, color: K.counterCol, alpha: K.counterA * 0.9 });
  }
};

// ---------- s5's end state, if s5 isn't loaded ----------
// main board with the agent slots and the trained field, two small tool boards at the sides, the answer's tokens
// resting in their slots, the agent prompt + answer as the line, a wide camera
function s5Fallback(S) {
  const A = ST.AGENT;
  const B = S.board(Object.assign({ x: 0, y: 0, slots: A.slots, field: AF.FIELD.trained, tension: 0.45 }, ST.BOARD));
  const side = B.W / 2 + 2.7;
  for (const tl of A.tools) S.board(Object.assign({}, ST.BOARD, { scale: 0.4, x: (tl.side === 'left' ? -1 : 1) * side, y: 0, slots: 4, title: tl.name, field: AF.FIELD.trained, tension: 0.45 }));
  const ids = { '4': 19, snowing: 48419 };
  A.answer.forEach((wd, i) => { const k = B.slotOf(wd); if (k < 0) return; S.token({ id: ids[wd] ?? (U.hash(wd) % 50000), x: B.binX(k), y: B.bottom + B.tokenR * 1.08, th: (i * 1.7) % U.TAU, R: B.tokenR, pin: true }); });
  const L = S.line({ x: 0, y: B.top + ST.LINE.dy, size: ST.LINE.size, maxW: ST.LINE.maxW, align: 'left', valign: 'bottom' });
  L.set(A.prompt, 'normal', { instant: true }); L.add(A.answer, { style: 'lit' }); L.snap();
  S.cam.set({ x: 0, y: (B.bottom + B.top + 3.4) / 2, w: 2 * (side + 2) + 1, h: B.H + 4.4 });
}
CTX.s5Fallback = s5Fallback;
// the main board after a previous scene's AF.ends: the full-size one nearest the origin
CTX.mainBoard = (S) => S.boards.filter((b) => b.visible !== false).reduce((a, b) => (!a || b.scale > a.scale + 1e-6 || (Math.abs(b.scale - a.scale) < 1e-6 && Math.hypot(b.x, b.y) < Math.hypot(a.x, a.y)) ? b : a), null);

// ===================== s6 =====================
// the close-up: a patch of the trained field (board-local), framed at least CU.w × CU.h
const CU = { x: -1.55, y: 1.2, w: 2.5, h: 2.5 };
// rounds: user turn u is typed, then everything so far falls and model turn u + 1 is written. Times are absolute.
const ROUNDS = [
  { type: 16.6, typeDur: 1.35, sweep: 18.2, sweepDur: 1.6, deadline: 23.2, fly: true, speed: 4.2 },
  { type: 23.6, typeDur: 0.85, sweep: 24.7, sweepDur: 1.55, deadline: 28.6, fly: true, speed: 4.4 },
  { type: 28.9, typeDur: 0.6, sweep: 29.7, sweepDur: 1.45, deadline: 33.1, fly: false, speed: 4.6 },
  { type: 33.3, typeDur: 0.42, sweep: 33.9, sweepDur: 1.35, deadline: 37.0, fly: false, speed: 4.7 },
  { type: 37.2, typeDur: 0.36, sweep: 37.7, sweepDur: 1.3, deadline: 40.7, fly: false, speed: 4.8 },
  { type: 40.9, typeDur: 0.3, sweep: 41.3, sweepDur: 1.3, deadline: 44.4, fly: false, speed: 4.8 },
];
const SETTLE = 44.8;   // rain gone: the field eases onto CTX.D6 exactly, then the hold

AF.scene({
  id: 's6', title: 'Context', sec: 48, order: 6,
  enter(S) {
    const K = CTX.init(S);
    let E = null;
    if (AF.ends && typeof AF.ends.s5 === 'function') {
      try { E = AF.ends.s5(S); } catch (e) { console.error('s6: AF.ends.s5 failed, rebuilding it', e); S.phys.clear(); S.boards.length = 0; S.lines.length = 0; E = null; }
    }
    if (!S.boards.length) s5Fallback(S);
    const B = (S.B = (E && E.B && S.boards.includes(E.B) ? E.B : CTX.mainBoard(S)));
    S.prevDraw = E && typeof E.draw === 'function' ? E.draw : null;   // s5's apparatus (chutes), fading with its boards
    CTX.adopt(S, B);
    S.phys.speed = 4.2;
    const olds = S.boards.filter((b) => b !== B), lines = S.lines.slice(), bodies = S.phys.balls.slice();
    // 1. clear s5: tool boards, the line and the resting tokens fade; the slots flip to the conversation's words
    K.scrimA = 0;
    const ext0 = B.extAlpha ?? 1;
    S.at(0.15, () => S.anim(1.2, (k) => {
      if (B.ext) B.extAlpha = lerp(ext0, 1, k);   // s5 may have dimmed the endless field round its tool boards
      for (const b of olds) b.alpha = (b._a0 ?? (b._a0 = b.alpha)) * (1 - k);
      for (const L of lines) L.alpha = (L._a0 ?? (L._a0 = L.alpha)) * (1 - k);
      for (const b of bodies) if (b.kind === 1) b.alpha = (b._a0 ?? (b._a0 = b.alpha ?? 1)) * (1 - k);
    }, ease.sine, () => { for (const b of olds) b.remove(); for (const L of lines) L.visible = false; for (const b of bodies) b.alive = false; S.prevDraw = null; if (B.ext) B.setExt(true); }));
    for (const b of bodies) if (b.kind === 0) b.alive = false;
    S.at(0.7, () => B.setLabels(CTX.SLOTS, { stagger: 0.04 }));
    S.postTo({ trail: 0.55, bloom: 1 }, 1);

    // 2. close-up: single tokens fall; every hit leaves its flap a little turned (dashed ghost = where it was)
    const cu = { x: B.x + CU.x, y: B.y + CU.y, w: CU.w, h: CU.h };
    S.at(1.0, () => S.cam.to(cu, 3.0, ease.io));
    S.at(1.4, () => S.anim(1.8, (k) => { S.phys.speed = lerp(4.2, 1.25, k); }));
    S.at(3.4, () => { K.nudge = 0.11; K.ghost = true; });
    const ids = ST.TURNS[0].text.split(' ').map((w) => 1000 + (U.hash(CTX.norm(w)) % 48000));
    const drop = (t, i, dx) => S.at(t, () => {
      // released in the gap between two rows just above the view, so it comes straight in
      const vTop = S.cam.y + S.cam.span / 2, r = clamp(Math.floor((B.fieldTop - (vTop + 0.45)) / B.DY), 0, B.rows - 2), y = B.fieldTop - (r + 0.5) * B.DY;
      const tok = S.token({ id: ids[i % ids.length], x: cu.x + dx, y, th: S.rand(0, U.TAU), R: B.tokenR, vx: i < 5 ? 0 : S.rand(-0.15, 0.15), vy: -0.6 });
      if (tok) { tok.tx = cu.x + dx * 0.4; tok.sg = 1.8; tok.sy = 99; tok.leanMax = 0.8; tok.cu = true; }
    });
    // the singles come down the same lines twice or three times, so the same flaps take hit after hit and the steps add up
    [[4.0, -0.22], [5.3, -0.22], [6.6, -0.22], [7.8, 0.42], [8.9, 0.42]].forEach(([t, dx], i) => drop(t, i, dx));
    for (let i = 0; i < 9; i++) drop(10.1 + i * 0.25, 5 + i, S.rand(-0.85, 0.85));
    // tokens that reach the slots fade away (the close-up's balls aren't part of the conversation's picture)
    K.onLand.push((b) => { if (b.cu) S.later(0.6, () => S.anim(0.6, (k) => { b.alpha = 1 - k; }, ease.lin, () => { b.alive = false; })); });

    // 3. zoom out: the column appears; each round everything so far falls and the next answer is written
    const col = (S.col = K.col = new Column(S, B));
    ST.TURNS.forEach((t) => col.addTurn(t.who, t.text, { hidden: true }));
    K.camFn = () => CTX.cam(S, B, col);
    S.at(13.4, () => {
      K.ghost = false;
      S.cam.to(CTX.cam(S, B, col, { h: 1.2 }), 3.0, ease.io);
      S.anim(2.4, (k) => { S.phys.speed = lerp(1.25, 4.2, k); K.ghostA = 1 - k; });
      S.anim(2.6, (k) => { K.scrimA = k; }, ease.sine);
      for (const b of S.phys.balls) if (b.kind === 1 && b.alive) S.anim(0.8, (k) => { b.alpha = 1 - k; }, ease.lin, () => { b.alive = false; });
    });
    S.at(16.4, () => { K.follow = true; K.ghosts.clear(); });
    S.at(16.2, () => S.anim(0.8, (k) => { K.counterA = k; }));
    // the field drifts with every hit from here on: small nudges, and a pull toward the conversation's field
    S.at(15.8, () => { K.nudge = 0.012; K.nudgeAll = true; B.train(CTX.D6, { rate: 0.022, noise: 0.004, finish: 44.6 - 15.8 }); });
    ROUNDS.forEach((r, ri) => {
      const u = ri * 2, a = u + 1;
      S.at(r.type, () => { CTX.type(S, col.turns[u], r.typeDur); S.anim(0.6, (k) => { S.phys.speed = lerp(S.phys.speed, r.speed, k); }); });
      S.at(r.sweep, () => {
        const words = col.words.filter((w) => w.on && !w.gone && w.turn.i <= u);
        const total = words.reduce((n, w) => n + w.tok, 0);
        CTX.sweep(S, words, r.sweepDur, { round: ri + 1 });
        CTX.writer(S, col.turns[a], { round: ri + 1, total, deadline: r.deadline, fly: r.fly, rate: r.fly ? 14 : 26 });
      });
    });
    K.onLand.push((b, k) => { if (b.round) B.light(k, 0.55); });
    // 4. the rain thins; the field settles on the conversation's drifted field; hold on the wall of text
    S.at(SETTLE, () => { K.nudge = 0; K.nudgeAll = false; B.stopTraining(); B.setField(CTX.D6, 1.2, ease.io); });
  },
  update(S, t, dt) {
    CTX.update(S, dt);
    // close-up tokens that drop out of the close-up's frame (or come to rest on a flap) fade away quietly, so none sits
    // and then jumps when the engine nudges it on
    if (S.t < 13.4) for (const b of S.phys.balls) {
      if (!b.cu || !b.alive || b._fading) continue;
      // "resting" = staying within a small circle (a token rocking on a flap counts too)
      if (b._ax === undefined || Math.hypot(b.x - b._ax, b.y - b._ay) > 0.12) { b._ax = b.x; b._ay = b.y; b._at = S.t; }
      if (b.y < S.cam.y - S.cam.span / 2 - 0.4 || S.t - b._at > 0.5) { b._fading = true; S.anim(0.45, (k) => { b.alpha = 1 - k; }, ease.lin, () => { b.alive = false; }); }
    }
  },
  draw(S, R) {
    if (S.prevDraw) { try { S.prevDraw(S, R); } catch (e) { S.prevDraw = null; } }
    CTX.draw(S, R);
  },
});

// s6's end, rebuilt from scratch: the whole conversation in the column, the drifted field, the wide camera
AF.ends = AF.ends || {};
AF.ends.s6 = (S) => {
  const K = CTX.init(S);
  const B = (S.B = CTX.board(S, CTX.D6));
  const col = (S.col = K.col = new Column(S, B));
  ST.TURNS.forEach((t) => col.addTurn(t.who, t.text));
  col.snap();
  K.counterA = 1; K.countShown = K.count = col.tokens();
  K.camFn = () => CTX.cam(S, B, col);
  S.cam.set(K.camFn());
  return { B, col, K };
};
})();
