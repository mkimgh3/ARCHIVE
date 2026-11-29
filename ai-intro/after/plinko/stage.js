// The plinko stage: scene registry (AF.scene, AF.SCENES, AF.BEATS), the per-frame bridge AF.frame() that index.html
// (or dev.html) calls, scene state objects S with their helpers, the sentence line component, and the chat hand-over.
// See plinko/API.md for the contract.
(() => {
'use strict';
const AF = (window.AF = window.AF || {});
const U = AF.util, { clamp, lerp, ease } = U;

// ================= registry =================
const SCENES = (AF.SCENES = AF.SCENES || []);
const BEATS = (AF.BEATS = AF.BEATS || []);
const orderOf = (d) => (typeof d.order === 'number' ? d.order : (/^s(\d+)/.exec(d.id) ? +/^s(\d+)/.exec(d.id)[1] : 100));
function rebuildBeats() {
  SCENES.sort((a, b) => orderOf(a) - orderOf(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  BEATS.length = 0;
  for (const d of SCENES) if (!d.dev) BEATS.push({ id: d.id, title: d.title || d.id, sec: d.sec, order: orderOf(d), auto: true, plinko: true });
}
// AF.scene({ id, title, sec, order?, dev?, enter(S), update?(S, t, dt), under?(S, R), draw?(S, R) })
AF.scene = function scene(def) {
  if (!def || !def.id) throw new Error('AF.scene: a scene needs an id');
  if (typeof def.enter !== 'function') throw new Error(`AF.scene(${def.id}): needs enter(S)`);
  def.sec = def.sec ?? 10;
  const i = SCENES.findIndex((d) => d.id === def.id); if (i >= 0) SCENES.splice(i, 1);
  SCENES.push(def); rebuildBeats();
  return def;
};
AF.sceneById = (id) => SCENES.find((d) => d.id === id) || null;

// ================= sentence line =================
// A line of words in world space: prompt tokens plus appended output words, each with a style, animated in, wrapping
// inside maxW. Words keep their current (animated) position and report it (pos(i)) so tokens can start from them.
const PUNCT = /^[.,!?;:%)\]’'”…]/;
class Line {
  constructor(S, o = {}) {
    this.S = S;
    this.x = o.x ?? 0; this.y = o.y ?? 8; this.size = o.size ?? 0.55; this.maxW = o.maxW ?? 9.4;
    this.align = o.align ?? 'left'; this.valign = o.valign ?? 'top'; this.lh = o.lh ?? 1.45;
    this.font = o.font ?? 'sans'; this.weight = o.weight ?? (this.font === 'mono' ? 400 : 300);
    this.alpha = o.alpha ?? 1; this.fromChat = 0; this.moveDur = o.moveDur ?? 0.8; this.appearDur = o.appearDur ?? 0.5; this.rise = o.rise ?? 0.45;
    this.words = []; this.visible = true; this.style0 = o.style ?? 'normal';
    if (o.words) this.set(o.words, this.style0, { instant: true });
  }
  // a word from a BPE token { t: ' Chat', id } (leading space = space before) or a plain string (punctuation sticks)
  _mk(raw, style, o = {}) {
    let text, sp, id;
    if (typeof raw === 'object' && raw) { text = String(raw.t ?? raw.text ?? ''); id = raw.id; sp = /^\s/.test(text); text = text.replace(/^\s+/, ''); }
    else { text = String(raw); sp = /^\s/.test(text) || !PUNCT.test(text.trim()); text = text.trim(); }
    return { text, sp, id, style: o.style || style || this.style0, x: 0, y: 0, cs: this.size, tx: 0, ty: 0, k: o.instant ? 1 : 0, delay: o.delay ?? 0, a: 1, alpha: 1, w: 0, tw: null, fly: null, hl: 0, placed: false };
  }
  set(words, style, o = {}) { this.words = words.map((w) => this._mk(w, style, o)); this.layout(true); return this; }
  // append one word (or an array); o: { style, delay, from: {x, y} (fly in from there), instant }
  add(w, o = {}) {
    const list = Array.isArray(w) ? w : [w];
    const first = this.words.length;
    list.forEach((x, i) => {
      const wd = this._mk(x, o.style, { ...o, delay: (o.delay ?? 0) + i * (o.stagger ?? 0.08) });
      if (o.hidden) { wd.a = 0; wd.alpha = 0; wd.k = 1; wd.delay = 0; }
      else if (o.from) wd.fly = { fx: o.from.x, fy: o.from.y, fs: o.fromSize ?? this.size * 0.75, t: -(wd.delay), dur: o.flyDur ?? 0.9 };
      this.words.push(wd);
    });
    this.layout();
    return first;
  }
  get count() { return this.words.length; }
  style(i, s) { const w = this.words[i]; if (w) w.style = s; return this; }
  text(i, t) { const w = this.words[i]; if (w && w.text !== t) { w.text = t; this.layout(); } return this; }
  hl(i, v = 1) { const w = this.words[i]; if (w) w.hl = v; return this; }
  hide(i) { const w = this.words[i]; if (w) w.a = 0; return this; }
  show(i) { const w = this.words[i]; if (w) w.a = 1; return this; }
  // remove words from index i on (fading out quickly)
  clear(from = 0) { this.words.length = Math.min(this.words.length, from); this.layout(); return this; }
  // set a word's current position/size now (x = left, y = baseline, size): e.g. from S.chat.tokens(); it then
  // moves to its place in the line over moveDur
  // o.hold: stay there until settle()
  place(i, box, o = {}) { const w = this.words[i]; if (!w) return this; w.x = box.x; w.y = box.y; w.cs = box.size ?? w.cs; w.k = 1; w.placed = !o.hold; w.tw = o.hold ? null : { x0: w.x, y0: w.y, s0: w.cs, t: 0, dur: this.moveDur }; return this; }
  // move every word from where it is now to its place in the line (o: { dur, stagger (s per word), from (index) })
  settle(o = {}) { const d = o.dur ?? this.moveDur, st = o.stagger ?? 0; this.words.forEach((w, i) => { if (i < (o.from ?? 0)) return; w.placed = false; w.tw = { x0: w.x, y0: w.y, s0: w.cs, t: -i * st, dur: d }; }); return this; }
  // show a word added with { hidden: true } (it already holds its place), optionally flying in from a world point
  reveal(i, o = {}) { const w = this.words[i]; if (!w) return this; w.a = 1; w.alpha = 1; w.k = 0; if (o.style) w.style = o.style; if (o.from) { w.fly = { fx: o.from.x, fy: o.from.y, fs: o.fromSize ?? this.size * 0.75, t: -(o.delay ?? 0), dur: o.flyDur ?? 0.9 }; } else w.delay = o.delay ?? 0; return this; }
  // jump every word to its target
  snap() { for (const w of this.words) { w.x = w.tx; w.y = w.ty; w.cs = this.size; w.tw = null; w.k = 1; w.fly = null; } return this; }
  // world position of word i: centre x, middle y, width, height (font size), baseline, left
  pos(i, target = false) {
    const w = this.words[i]; if (!w) return null;
    const x = target ? w.tx : w.x, y = target ? w.ty : w.y, s = target ? this.size : w.cs, wd = AF.measure(w.text, this.font, this.weight) * s;
    return { x: x + wd / 2, y: y + s * 0.32, w: wd, h: s, baseline: y, left: x };
  }
  get bottom() { let b = this.y; for (const w of this.words) b = Math.min(b, w.ty); return b; }
  get top() { let t = -1e9; for (const w of this.words) t = Math.max(t, w.ty + this.size); return t === -1e9 ? this.y + this.size : t; }
  layout(instant = false) {
    const s = this.size, sp = AF.measure(' ', this.font, this.weight) * s, lines = [[]], lw = [0];
    // words without a leading space stick to the one before (never break before punctuation)
    for (let i = 0; i < this.words.length; i++) {
      const w = this.words[i]; w.w = AF.measure(w.text, this.font, this.weight) * s;
      const cur = lines.length - 1, gap = lines[cur].length && w.sp ? sp : 0, need = lw[cur] + gap + w.w;
      if (need > this.maxW && lines[cur].length && w.sp) { lines.push([w]); lw.push(w.w); } else { lines[cur].push(w); lw[cur] = need; }
    }
    const nL = lines.length, y0 = this.valign === 'bottom' ? this.y + (nL - 1) * this.lh * s : this.y;
    lines.forEach((ln, li) => {
      let x = this.align === 'left' ? this.x - this.maxW / 2 : this.align === 'right' ? this.x + this.maxW / 2 - lw[li] : this.x - lw[li] / 2;
      ln.forEach((w, j) => {
        if (j && w.sp) x += sp;
        const nx = x, ny = y0 - li * this.lh * s; x += w.w;
        if (instant || (!w.placed && w.k === 0 && !w.fly)) { w.x = w.tx = nx; w.y = w.ty = ny; w.cs = s; w.tw = null; return; }
        if (Math.abs(nx - w.tx) > 1e-6 || Math.abs(ny - w.ty) > 1e-6 || w.placed) { w.tw = { x0: w.x, y0: w.y, s0: w.cs, t: 0, dur: this.moveDur }; w.placed = false; }
        w.tx = nx; w.ty = ny;
      });
    });
    this.nLines = nL;
  }
  update(dt) {
    for (const w of this.words) {
      if (w.delay > 0) { w.delay -= dt; continue; }
      if (w.fly) {
        const f = w.fly; f.t += dt;
        if (f.t >= 0) { const k = ease.io(clamp(f.t / f.dur)); w.x = lerp(f.fx, w.tx, k) + Math.sin(k * Math.PI) * this.size * 1.2; w.y = lerp(f.fy, w.ty, k); w.cs = lerp(f.fs, this.size, k); w.k = 1; }
        if (f.t >= f.dur) { w.fly = null; w.x = w.tx; w.y = w.ty; w.cs = this.size; w.hl = Math.max(w.hl, 1); }
        continue;
      }
      if (w.k < 1) w.k = Math.min(1, w.k + dt / this.appearDur);
      if (w.tw) { const t = w.tw; t.t += dt; const k = ease.io(clamp(t.t / t.dur)); w.x = lerp(t.x0, w.tx, k); w.y = lerp(t.y0, w.ty, k); w.cs = lerp(t.s0, this.size, k); if (t.t >= t.dur) w.tw = null; }
      w.alpha += (w.a - w.alpha) * Math.min(1, dt * 6);
      if (w.hl > 0) w.hl = Math.max(0, w.hl - dt * 0.8);
    }
  }
  draw(R) {
    if (!this.visible || this.alpha <= 0.003) return;
    const C = AF.chat, fc = this.fromChat;
    for (const w of this.words) {
      if (w.delay > 0 && !w.fly) continue;
      if (w.fly && w.fly.t < 0) continue;
      const k = w.fly ? 1 : ease.out(w.k), al = this.alpha * w.alpha * k;
      if (al <= 0.003) continue;
      const st = AF.STYLE[w.style] || AF.STYLE.normal, y = w.y - (1 - k) * this.rise * w.cs;
      if (fc > 0.001 && C) {   // the chat's own look (font, weight, colour), cross-faded away by fromChat → 0
        R.text(w.text, w.x, y, { size: w.cs, font: C.FONT, weight: 400, color: '#f1f1ef', alpha: al * fc });
      }
      if (fc < 0.999) R.text(w.text, w.x, y, { size: w.cs, font: this.font, weight: this.weight, color: st.color, alpha: al * (1 - fc), glow: Math.max(st.glow, w.hl) });
    }
  }
}
AF.Line = Line;

// ================= chat hand-over =================
// Draws the opening's final ChatGPT frame on the plinko canvas exactly where the opening leaves it, and maps its words
// into world coordinates for the current camera.
function chatHelper(S) {
  const C = AF.chat;
  const H = {
    // where the picture sits (CSS px)
    rect: () => C.rectFor(S.R.W, S.R.H),
    // draw it. o: { alpha, gt (default C.SEC), cursor (false), parts: { bg, greet, bubble, ask, reply, box } (alphas) }
    draw(R, o = {}) {
      if (!C) return;
      const r = H.rect(), c = R.ctx, a = o.alpha ?? 1; if (a <= 0.003) return;
      c.save();
      c.setTransform((R.dpr * r.w) / C.LW, 0, 0, (R.dpr * r.h) / C.LH, R.dpr * r.x, R.dpr * r.y);
      c.globalAlpha = a;
      if (!o.parts) {
        // the opening's own drawing code (it sets globalAlpha = 1 itself, so partial alpha goes through a layer)
        if (a >= 1) C.draw(c, o.gt ?? C.SEC, { cursor: o.cursor ?? false });
        else { C.draw(H._layer(), o.gt ?? C.SEC, { cursor: o.cursor ?? false }); c.setTransform(R.dpr, 0, 0, R.dpr, 0, 0); c.globalAlpha = a; c.drawImage(H._cv, r.x, r.y, r.w, r.h); }
        c.restore(); return;
      }
      const L = C.layout(), P = { bg: 1, greet: 1, bubble: 1, ask: 1, reply: 1, box: 1, ...o.parts }, rr = C.roundRect;
      const A = (k) => clamp(P[k]) * a;
      c.textBaseline = 'alphabetic'; c.textAlign = 'left';
      if (A('bg') > 0) { c.globalAlpha = A('bg'); c.fillStyle = L.bg; c.fillRect(0, 0, C.LW, C.LH); }
      if (A('greet') > 0) { c.globalAlpha = A('greet'); c.font = `${L.greet.px}px ${L.font}`; c.fillStyle = L.greet.color; c.fillText(L.greet.text, L.greet.x, L.greet.y); }
      if (A('box') > 0) { const b = L.box; c.globalAlpha = A('box'); c.fillStyle = b.fill; rr(c, b.x, b.y, b.w, b.h, b.r); c.fill(); c.font = `${b.placeholder.px}px ${L.font}`; c.fillStyle = b.placeholder.color; c.fillText(b.placeholder.text, b.placeholder.x, b.placeholder.y); }
      if (A('bubble') > 0) { const b = L.ask.bubble; c.globalAlpha = A('bubble'); c.fillStyle = b.fill; rr(c, b.x, b.y, b.w, b.h, b.r); c.fill(); }
      if (A('ask') > 0) { c.globalAlpha = A('ask'); c.font = `${L.ask.px}px ${L.font}`; c.fillStyle = L.ask.color; c.fillText(L.ask.text, L.ask.x, L.ask.y); }
      if (A('reply') > 0) { c.globalAlpha = A('reply'); c.font = `${L.reply.px}px ${L.font}`; c.fillStyle = L.reply.color; for (const ln of L.reply.lines) c.fillText(ln.text, ln.x, ln.y); }
      c.restore();
    },
    _layer() {   // an offscreen copy for drawing the whole frame at partial alpha
      if (!H._cv) { H._cv = document.createElement('canvas'); H._cv.width = C.LW; H._cv.height = C.LH; }
      const g = H._cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, C.LW, C.LH); return g;
    },
    // chat canvas px → world (for the scene's camera as it is now; valid inside enter())
    toWorld(px, py) { const r = H.rect(); return S.toWorld(r.x + (px * r.w) / C.LW, r.y + (py * r.h) / C.LH); },
    // world size of a chat font px
    size(px) { const r = H.rect(); return (px * r.h) / C.LH / (S.R.H / S.cam.span); },
    // the words of 'ask' | 'reply' | 'greet' as world boxes { text, x (left), y (baseline), w, size, cx, cy }
    words(part = 'ask') {
      const L = C.layout(), out = [];
      const add = (wb, px) => { const p = H.toWorld(wb.x, wb.y), s = H.size(px), w = H.size(wb.w); out.push({ text: wb.text, x: p.x, y: p.y, w, size: s, cx: p.x + w / 2, cy: p.y + s * 0.32 }); };
      if (part === 'ask') for (const w of L.ask.words) add(w, L.ask.px);
      else if (part === 'greet') for (const w of L.greet.words) add(w, L.greet.px);
      else for (const ln of L.reply.lines) for (const w of ln.words) add(w, L.reply.px);
      return out;
    },
    // world boxes for BPE tokens of the question ({ t, id } list whose texts join to the question), measured in the
    // chat's own font: { text, id, x (left), y (baseline), w, size, cx, cy }
    tokens(toks = (AF.STORY && AF.STORY.PROMPT) || []) {
      const L = C.layout(), g = H._mc || (H._mc = document.createElement('canvas').getContext('2d'));
      g.font = `${L.ask.px}px ${L.font}`;
      let pre = '';
      return toks.map((tk) => {
        const raw = String(tk.t), lead = raw.match(/^\s*/)[0];
        const x0 = L.ask.x + g.measureText(pre + lead).width, x1 = L.ask.x + g.measureText(pre + raw).width;
        pre += raw;
        const p = H.toWorld(x0, L.ask.y), s = H.size(L.ask.px), w = H.size(x1 - x0);
        return { text: raw.trim(), id: tk.id, x: p.x, y: p.y, w, size: s, cx: p.x + w / 2, cy: p.y + s * 0.32 };
      });
    },
  };
  return H;
}

// ================= scene state =================
let LATER_SEQ = 0;
function makeS(def, R, seed) {
  const sd = U.hash(seed, def.id);
  const S = {
    id: def.id, def, t: 0, dt: 0, sec: def.sec, seed: sd, R,
    rng: U.rng(sd),
    phys: new AF.Phys({ seed: U.hash(sd, 'phys') }),
    boards: [], lines: [], cam: new AF.Camera(),
    post: { ...AF.POST_DEFAULT }, drawTokens: true,
    _laters: [], _anims: [], _emitters: [],
  };
  S.cam.aspect = R.W / R.H;
  S.rand = (a = 0, b = 1) => a + (b - a) * S.rng();
  // screen (CSS px) ↔ world for the scene's camera as it is now (R.toWorld uses the last drawn frame's camera)
  S.toWorld = (sx, sy) => { const ppu = R.H / S.cam.span; return { x: S.cam.x + (sx - R.W / 2) / ppu, y: S.cam.y - (sy - R.H / 2) / ppu }; };
  S.toScreen = (x, y) => { const ppu = R.H / S.cam.span; return { x: R.W / 2 + (x - S.cam.x) * ppu, y: R.H / 2 - (y - S.cam.y) * ppu }; };
  // timers: at(t) = absolute scene time; later(d) = d seconds from now. Return a handle with cancel().
  S.at = (t, fn) => {
    const l = { t, fn, seq: LATER_SEQ++, cancelled: false, cancel() { this.cancelled = true; } };
    const a = S._laters; let i = a.length; while (i > 0 && (a[i - 1].t > t || (a[i - 1].t === t && a[i - 1].seq > l.seq))) i--; a.splice(i, 0, l);
    return l;
  };
  S.later = (d, fn) => S.at(S.t + Math.max(0, d), fn);
  // fn(k) every frame for dur seconds, k eased 0 → 1 (fn(0) runs now); done() at the end. Returns { cancel() }.
  S.anim = (dur, fn, ez = ease.io, done) => {
    const a = { t: 0, dur: Math.max(1e-6, dur), fn, ease: ez || ease.lin, done, cancelled: false, cancel() { this.cancelled = true; } };
    S._anims.push(a); fn(a.ease(0)); return a;
  };
  // call fn() rate times per second (fractional rates accumulate); e.rate may change; e.stop()
  S.emit = (rate, fn) => { const e = { rate, acc: 0, fn, on: true, stop() { this.on = false; } }; S._emitters.push(e); return e; };
  S.board = (o = {}) => { const b = new AF.Board(S.phys, o); S.boards.push(b); return b; };
  S.line = (o = {}) => { const L = new Line(S, o); S.lines.push(L); return L; };
  S.token = (o) => S.phys.token(o);
  S.ball = (o) => S.phys.ball(o);
  // rain over a board (or an x range): { board | x1, x2, y }, rate (balls/s), r, vx (spread), color
  S.rain = (o = {}) => {
    const b = o.board, x1 = o.x1 ?? (b ? b.left + 0.25 * b.scale : -4.7), x2 = o.x2 ?? (b ? b.right - 0.25 * b.scale : 4.7), y = o.y ?? (b ? b.spawnY : 7), r = o.r ?? (b ? b.rainR : 0.042);
    return S.emit(o.rate ?? 60, () => S.phys.ball({ x: lerp(x1, x2, S.rng()), y: y + S.rng() * (o.dy ?? 0.4), vx: (S.rng() - 0.5) * (o.vx ?? 0.4), vy: o.vy ?? 0, r, color: o.color }));
  };
  // turn word i of a line into a token: it shrinks into a circle at the word, flies to `to` along an arc and bends
  // into its lumpy shape; the word fades. Returns the token (pinned at `to`; drop it with board.drop / phys.release).
  // o: { id, R, to: {x, y}, dur (0.9), arc (0.4), hideWord (true), keepWord, done(tok), th }
  S.tokenFromWord = (line, i, o = {}) => {
    const p = line.pos(i), w = line.words[i];
    const id = o.id ?? w.id ?? U.hash(w.text) % 50000, R0 = o.R ?? 0.065;
    const to = o.to || { x: p.x, y: p.y }, dur = o.dur ?? 0.9, sc0 = o.scale0 ?? Math.max(1, (p.h * 0.42) / R0);
    const tok = S.phys.token({ id, R: R0, x: p.x, y: p.y, th: o.th ?? 0, pin: true, morph: 0, alpha: 0, scale: sc0, label: w.text, idAlpha: 0 });
    if (!tok) return null;
    S.anim(dur, (k) => {
      const e = ease.io(k);
      tok.x = lerp(p.x, to.x, e); tok.y = lerp(p.y, to.y, e) + Math.sin(e * Math.PI) * (o.arc ?? 0.4);
      tok.alpha = clamp(k * 4); tok.scale = lerp(sc0, 1, ease.io(clamp(k * 1.3))); tok.morph = U.smooth((k - 0.35) / 0.65); tok.idAlpha = U.smooth((k - 0.6) / 0.4);
      if (o.hideWord !== false) w.a = 1 - clamp(k * 3);
    }, ease.lin, () => { tok.x = to.x; tok.y = to.y; tok.scale = 1; tok.morph = 1; tok.idAlpha = 1; o.done && o.done(tok); });
    return tok;
  };
  // post settings: S.post (amount, bloom, trail, scan, grain, vignette, fringe, soft, fade); tween with postTo
  S.postTo = (o, dur = 1, ez = ease.io) => { const from = { ...S.post }; return S.anim(dur, (k) => { for (const key in o) S.post[key] = lerp(from[key], o[key], k); }, ez); };
  S.chat = chatHelper(S);
  return S;
}
function stepS(S, dt) {
  S.dt = dt; S.t += dt;
  const L = S._laters;
  while (L.length && L[0].t <= S.t + 1e-9) { const l = L.shift(); if (!l.cancelled) l.fn(S); }
  if (S._anims.length) {
    const as = S._anims.slice();
    for (const a of as) {
      if (a.cancelled) continue;
      a.t += dt; const k = clamp(a.t / a.dur); a.fn(a.ease(k));
      if (k >= 1) { a.cancelled = true; a.done && a.done(); }
    }
    S._anims = S._anims.filter((a) => !a.cancelled);
  }
  for (const e of S._emitters) { if (!e.on) continue; e.acc += dt * e.rate; let n = 0; while (e.acc >= 1 && n++ < 400) { e.acc -= 1; e.fn(); } }
  if (S.def.update) S.def.update(S, S.t, dt);
  S.phys.work(Math.round(S.phys.planBudget * Math.min(4, Math.max(0.25, dt * 60))));   // planning keeps pace with scene time, whatever the frame rate
  S.phys.run(dt);
  // streak samples every 1/60 s of scene time (not per drawn frame), so their length never depends on the frame rate
  S._stk = (S._stk || 0) + dt;
  const nk = Math.min(8, Math.floor(S._stk * 60 + 1e-6));
  if (nk > 0) { S._stk -= nk / 60; if (S.R && S.R.sampleStreaks) S.R.sampleStreaks(S.phys, nk); }
  for (const b of S.boards) b.update(dt);
  for (const ln of S.lines) ln.update(dt);
  S.cam.update(dt);
}

// ================= the stage (one per page) =================
const ST = (AF.stage = {
  R: null, S: null, def: null, seed: 1, visible: false, frozen: false, catching: false, lastHostT: 0, trFade: 0, trTarget: 0,
  ffDt: 1 / 60, maxStep: 1 / 30, ffCapMs: 30, zIndex: 2, parent: null, errors: 0,
  stats: { stepMs: 0, drawMs: 0, frameMs: 0, balls: 0, tokens: 0, flaps: 0 },
});
function ensure() {
  if (ST.R) return ST.R;
  const R = (ST.R = new AF.Renderer({ id: 'pl' }));
  const cv = R.canvas;
  cv.style.cssText = `position:fixed;inset:0;width:100%;height:100%;display:none;pointer-events:none;z-index:${ST.zIndex};background:#000`;
  (ST.parent || document.body).appendChild(cv);
  R.resize(window.innerWidth, window.innerHeight);
  return R;
}
ST.ensure = ensure;
function guard(fn, what) {
  try { return fn(); } catch (e) { ST.errors++; if (ST.errors < 20) console.error(`plinko ${ST.def ? ST.def.id : ''} ${what}:`, e); return undefined; }
}
function build(def) {
  const R = ensure();
  R.resize(window.innerWidth, window.innerHeight);
  R.clearTrails();
  ST.def = def; ST.frozen = false; ST.catching = false;
  const S = (ST.S = makeS(def, R, ST.seed));
  guard(() => def.enter(S), 'enter');
  return S;
}
// advance the current scene to time target; capMs > 0 limits the wall time spent (returns false if not there yet)
function advance(target, capMs, fixed) {
  const S = ST.S, t0 = performance.now();
  while (S.t < target - 1e-7) {
    const dt = Math.min(fixed ? ST.ffDt : ST.maxStep, target - S.t);
    guard(() => stepS(S, dt), 'update');
    if (capMs && performance.now() - t0 > capMs) return false;
  }
  return true;
}
function render(time, dt) {
  const R = ST.R, S = ST.S, def = ST.def, t0 = performance.now();
  S.cam.aspect = R.W / R.H;
  R.camSpeed = S.cam.speed;
  if (S.cam.jumped) { R.clearTrails(); S.cam.jumped = false; }
  Object.assign(R.post, S.post);
  // token ids are printed on the balls only in the tokens beat (and dev scenes) unless a scene sets S.ids
  R.showIds = S.ids ?? (def.ids ?? (def.id === 's1' || !!def.dev));
  R.post.fade = 1 - (1 - clamp(S.post.fade)) * (1 - clamp(ST.trFade));
  R.begin(S.cam);
  if (def.under) guard(() => def.under(S, R), 'under');
  for (const b of S.boards) R.board(b);
  for (const ln of S.lines) ln.draw(R);
  if (S.drawTokens) R.bodies(S.phys);
  if (def.draw) guard(() => def.draw(S, R), 'draw');
  R.end(time, dt);
  ST.stats.drawMs = performance.now() - t0;
}
// The bridge. f = { active (scene id or null), t (seconds into it), dt, time (absolute seconds), render (default true),
// sync (catch up fully this frame) }
AF.frame = function frame(f = {}) {
  const R = ensure(), cv = R.canvas, f0 = performance.now();
  if (f.chatT !== undefined) ST.chatT = f.chatT;   // seconds into the opening's ChatGPT beat (s1 redraws its cursor)
  if (!f.active) {
    if (ST.visible) { cv.style.display = 'none'; ST.visible = false; }
    ST.S = null; ST.def = null;
    ST.trFade = 0; ST.trTarget = 0; ST.frozen = false; ST.catching = false;   // the next entry starts clean
    return;
  }
  const def = AF.sceneById(f.active);
  if (!def) { if (!ST._warned) { console.warn('plinko: no scene', f.active); ST._warned = true; } if (ST.visible) { cv.style.display = 'none'; ST.visible = false; } return; }
  if (!ST.visible) { cv.style.display = 'block'; ST.visible = true; }
  // adaptive quality: if frames keep arriving slower than ~38 fps for 2 s, draw at fewer pixels (never below 0.7×)
  const hd = f.dt ?? 1 / 60;
  ST.slowT = hd > 1 / 38 ? (ST.slowT || 0) + hd : Math.max(0, (ST.slowT || 0) - hd * 0.5);
  if (ST.slowT > 2 && R.qScale > 0.71) { R.qScale = Math.max(0.7, R.qScale * 0.85); R.cw = 0; ST.slowT = 0; }
  if (R.resize(window.innerWidth, window.innerHeight) && ST.S) ST.S.cam.aspect = R.W / R.H;
  const t = Math.max(0, f.t ?? 0), dt = f.dt ?? 1 / 60;
  const s0 = performance.now();
  if (ST.def !== def || !ST.S) {
    build(def); ST.lastHostT = t;
    if (t > 0.25) { ST.catching = true; ST.trFade = 1; } else { ST.trFade = 0; ST.trTarget = 0; }
  } else if (ST.frozen) {
    // rewinding: hold still and fade; once t moves forward again, rebuild and fast-forward
    if (t > ST.lastHostT + 1e-6) { build(def); ST.catching = t > 0.25; ST.trFade = ST.catching ? 1 : ST.trFade; }
    ST.lastHostT = t;
  } else if (t < ST.S.t - 0.05) {
    ST.frozen = true; ST.lastHostT = t;
  }
  if (!ST.frozen) {
    const S = ST.S, delta = t - S.t;
    if (ST.catching || delta > 0.25) {
      ST.catching = !advance(t, f.sync ? 0 : ST.ffCapMs, true);
      if (ST.catching) ST.trFade = 1;
    } else if (delta > 0) advance(t, 0, false);
    ST.trTarget = ST.catching ? 1 : 0;
  } else ST.trTarget = 0.85;
  // the transition fade eases toward its target
  ST.trFade += (ST.trTarget - ST.trFade) * Math.min(1, (dt || 1 / 60) * (ST.trTarget > ST.trFade ? 6 : 3.2));
  if (ST.trFade < 0.002) ST.trFade = 0;
  ST.stats.stepMs = performance.now() - s0;
  if (f.render !== false) render(f.time ?? t, dt);
  const S = ST.S;
  ST.stats.balls = S.phys.balls.length; ST.stats.tokens = S.phys.count(1);
  ST.stats.flaps = S.boards.reduce((n, b) => n + b.flaps.length, 0);
  ST.stats.frameMs = performance.now() - f0;
};
// dev/test helpers: jump to a scene at t (synchronously), step it, render it
ST.go = (id, t = 0) => { const def = AF.sceneById(id); if (!def) throw new Error('no scene ' + id); ensure(); build(def); ST.lastHostT = t; advance(t, 0, true); ST.trFade = 0; ST.trTarget = 0; if (!ST.visible) { ST.R.canvas.style.display = 'block'; ST.visible = true; } render(t, 1 / 60); return ST.S; };
ST.render = (time) => { if (ST.S) render(time ?? ST.S.t, 1 / 60); };
})();
