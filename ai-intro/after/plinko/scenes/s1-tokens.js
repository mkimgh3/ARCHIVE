// s1 tokens: the chat dissolves around the question; its words split into BPE tokens, each shows its id, the id
// unfolds into a vector of 8 numbers, and each number flies to a circle and bends it into a bump: a lumpy ball. The
// camera pulls back onto an untrained board of level flaps; the balls drop one after another, wobble and roll off the
// level flaps and land on nonsense, which is written after the question.
(() => {
'use strict';
const AF = window.AF, U = AF.util, ST = AF.STORY, TAU = U.TAU, { clamp, lerp, ease } = U;

// ---- token kit: shared with s3-inference.js (both files carry the same copy; whichever loads first defines it) ----
if (!AF.tokKit) AF.tokKit = (() => {
  const K = {};
  // the main board, the sentence line and the standard whole-board view (story.js)
  K.board = (S, o) => S.board(Object.assign({ x: 0, y: 0, slots: ST.SLOTS }, o || {}, ST.BOARD));
  K.line = (S, B) => S.line({ x: 0, y: B.top + ST.LINE.dy, size: ST.LINE.size, maxW: ST.LINE.maxW, align: 'left', valign: 'bottom' });
  K.stdView = (B) => ({ x: 0, y: (B.bottom + B.top + 3.4) / 2, w: 11, h: B.H + 4.4 });
  // where the prompt's balls wait above the board before they drop (under the line)
  K.lineupY = (B) => B.top + 1.05;
  // a token's resting pose in slot k: centred, on the floor, on its most stable side (deterministic, so a scene's end
  // state can be rebuilt exactly by the next scene)
  K.restPose = (B, id, k) => {
    const sh = AF.tokenShape(AF.tokVec(id), { R: B.tokenR, off: AF.tokOff(id) }), xs = sh.xs;
    let best = 1e9, bt = 0;
    for (let i = 0; i < 360; i++) {
      const th = (i / 360) * TAU, co = Math.cos(th), si = Math.sin(th);
      let mn = 1e9; for (let j = 0; j < sh.N; j++) { const y = xs[2 * j] * si + xs[2 * j + 1] * co; if (y < mn) mn = y; }
      if (-mn < best - 1e-9) { best = -mn; bt = th; }
    }
    return { x: B.binX(k), y: B.bottom + 0.02 * B.scale + best, th: bt };
  };
  // a token that has just dropped into slot k falls the rest of the way under gravity (keeping its speed and spin),
  // turns onto its resting side as it falls, rocks once or twice and stops, pinned (the engine's unstick would keep it
  // rolling for ever). It starts the moment the token enters the slot, so there is no pause and no glide.
  K.land = (S, b, pose) => {
    const G = S.phys.G, sp = Math.max(0.2, S.phys.speed), x0 = b.x, y0 = b.y, th0 = b.th, vy = Math.min(0, b.vy || 0), w0 = b.w || 0;
    b.pin = true; b.path = null;
    const d = Math.max(0, y0 - pose.y), tf = (vy + Math.sqrt(vy * vy + 2 * G * d)) / G, Tf = Math.max(0.05, tf / sp), Tw = 0.42;
    const th1 = pose.th + TAU * Math.round((th0 + w0 * tf * 0.5 - pose.th) / TAU);
    const A = clamp((Math.abs(vy) + G * tf) * 0.012, 0.05, 0.2) * (w0 >= 0 ? 1 : -1);
    return S.anim(Tf + Tw, (k) => {
      const s = k * (Tf + Tw);
      if (s < Tf) { const tau = s * sp, e = U.smooth(s / Tf); b.x = lerp(x0, pose.x, e); b.y = Math.max(pose.y, y0 + vy * tau - (G * tau * tau) / 2); b.th = lerp(th0 + w0 * tau, th1, e); }
      else { const q = s - Tf; b.x = pose.x; b.y = pose.y; b.th = th1 + A * Math.exp(-q / 0.09) * Math.sin((TAU * q) / 0.17); }
    }, ease.lin, () => { b.x = pose.x; b.y = pose.y; b.th = pose.th; b.vx = b.vy = b.w = 0; b.settled = true; });   // (pose.th itself: the end state's exact angle)
  };
  // tokens resting in slots, rebuilt for an end state: [{ id, k, wn }] → bodies (pinned, landed)
  K.restTokens = (S, B, list) => list.map((o) => {
    const p = K.restPose(B, o.id, o.k);
    const b = S.token({ id: o.id, x: p.x, y: p.y, th: p.th, R: B.tokenR, pin: true });
    b.landed = { lander: B.lander, k: o.k, t: 0 }; b.settled = true; b.wn = o.wn; B.counts[o.k]++;
    return b;
  });
  // a camera that follows a body: eases in (log zoom) from wherever the camera is, then tracks it (damped).
  // Call K.followStep(S, dt) from the scene's update; K.unfollow(S, target, dur) eases back out.
  K.follow = (S, b, o = {}) => {
    const c = S.cam, dy = o.dy ?? -0.3;
    S._fol = { b, w: o.w ?? 2.8, h: o.h ?? 3.2, dy, dur: o.dur ?? 1.2, lam: o.lam ?? 6, t: 0, from: { x: c.x, y: c.y, span: c.span }, fx: b.x + (o.dx ?? 0), fy: b.y + dy, dx: o.dx ?? 0, x1: o.x1 ?? -1e9, x2: o.x2 ?? 1e9 };
    c.tw = null; c.fit = null;
  };
  K.followStep = (S, dt) => {
    const F = S._fol; if (!F) return;
    const c = S.cam, b = F.b; F.t += dt;
    const span = Math.max(F.h, F.w / c.aspect), k = ease.io(clamp(F.t / F.dur)), hw = (span * c.aspect) / 2;
    // (o.x1, o.x2: keep the view inside these x edges, e.g. a board's walls, but the body well inside the view)
    let tx = F.x2 - F.x1 > 2 * hw ? clamp(b.x + F.dx, F.x1 + hw, F.x2 - hw) : (F.x1 + F.x2) / 2;
    tx = clamp(tx, b.x - 0.45 * hw, b.x + 0.45 * hw);
    F.fx = U.damp(F.fx, tx, F.lam, dt); F.fy = U.damp(F.fy, b.y + F.dy, F.lam, dt);
    c.x = lerp(F.from.x, F.fx, k); c.y = lerp(F.from.y, F.fy, k);
    c.span = F.from.span * Math.exp(Math.log(span / F.from.span) * k);
    c.tw = null; c.fit = null;
  };
  K.unfollow = (S, target, dur = 2, ez = ease.io) => { S._fol = null; return S.cam.to(target, dur, ez); };

  // ---- planned falls on hinged flaps ----
  // The engine's planner runs a token against flaps that stand still. On this board a lumpy token can wedge between
  // two level flap ends and never leave, so plans on a level board fail. This planner runs the token alone on a private
  // copy of the board whose flaps swing on their springs when hit (only the flaps in motion are integrated), a few rows
  // at a time with fresh randomness, keeping runs that head for the slot (as the engine's planner does). The token then
  // replays its run exactly, and the flaps it touched replay their recorded swing with it, so what you see is what was
  // run (no ball passes through a flap or rests on thin air). The private copy is built from the board's own options,
  // so on an endless field (ext) it carries the outer flaps too and runs may wander out over them. Runs are thrown away
  // if the token touches a side wall over the field (invisible) or sits still for long (it would look stuck).
  // K.plan(S, B, src, k, { maxStall }) → job { ready, failed, path, tries, release(body) }; the scene calls K.work(S)
  // in update().
  // tries, each leaning harder or searching wider; the last one (rare: a slot against a wall) may touch a wall rather
  // than leave the token hanging at the top while the engine's planner takes over
  const TRIES = [
    { sg: 0.6, leanMax: 0.35, budget: 300 }, { sg: 1.0, leanMax: 0.6, budget: 450 }, { sg: 1.6, leanMax: 1.0, budget: 600, k: 8, kf: 20 },
    { sg: 1.0, leanMax: 0.7, budget: 900, k: 10, kf: 28, vx: 0.15 }, { sg: 2.4, leanMax: 1.6, budget: 1000, k: 10, kf: 32, vx: -0.15 },
    { sg: 0.8, leanMax: 0.5, budget: 1600, k: 12, kf: 40, vx: 0.25 }, { sg: 0.8, leanMax: 0.5, budget: 1600, k: 12, kf: 40, vx: -0.25 },
    { sg: 1.6, leanMax: 1.2, budget: 1000, k: 10, kf: 32, walls: true },
  ];
  const NOZ = [];
  K.world = (S, B) => {
    const M = S._kw || (S._kw = new Map());
    let W = M.get(B); if (W) return W;
    const P = new AF.Phys({ seed: U.hash(S.seed, 'kplan', S.boards.indexOf(B)) });
    const B2 = new AF.Board(P, Object.assign({}, B.o, { field: null }));
    const map = new Map(); B2._cols.forEach((c, i) => map.set(c, B._cols[i]));
    P.index();
    W = { P, B2, map, act: [], steps: 0, rej: { wall: 0, stall: 0 }, prand: U.rng(U.hash(S.seed, 'kprand', S.boards.indexOf(B))) };
    M.set(B, W);
    return W;
  };
  const setA = (c, a) => { c.a = a; c._a = a; c.co = Math.cos(a); c.si = Math.sin(a); };
  const syncRest = (W, B) => {
    for (const c of W.act) c._ka = 0; W.act.length = 0;
    B.flaps.forEach((f, i) => { const c = W.B2.flaps[i].c; Object.assign(c, { rest: f.c.rest, base: f.c.rest, w: 0, hinged: f.c.hinged, K: f.c.K, C: f.c.C, I: f.c.I }); setA(c, f.c.rest); });
  };
  const snap = (W) => { const s = []; for (const c of W.act) s.push(c, c.a, c.w); return s; };
  const restore = (W, s) => {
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
  function runW(W, b, y1, maxN, h, maxStall, walls) {
    const xy = [], evs = [], fl = [], fo = [], WL = W.B2.walls, yS = W.B2.slotTop;
    let still = 0;
    for (let i = 1; i <= maxN; i++) {
      const px = b.x, py = b.y;
      stepW(W, b, h);
      xy.push(b.x, b.y, b.th);
      for (let j = 0; j < b.hits.length; j += 3) {
        if (!walls && (b.hits[j] === WL[0] || b.hits[j] === WL[1]) && b.y > yS) { W.rej.wall++; return null; }   // an invisible wall (far out on an endless field): no
        evs.push({ i, c: W.map.get(b.hits[j]), vn: b.hits[j + 1], rn: b.hits[j + 2], dw: 0 });
      }
      for (let j = 0; j < b.spins.length; j += 2) evs.push({ i, c: W.map.get(b.spins[j]), vn: 0, rn: 0, dw: b.spins[j + 1] });
      // the flaps in motion near the token at this step (index, angle, spin), replayed onto the real flaps (only near it:
      // flaps it hit earlier settle by themselves, so a later token passing them never fights over them)
      fo.push(fl.length); for (const c of W.act) if (Math.abs(c.x - b.x) < 0.8 && Math.abs(c.y - b.y) < 0.8) fl.push(c.fi, c.a, c.w);
      // sitting still (hardly moving or turning) for long looks stuck: no
      if (Math.hypot(b.x - px, b.y - py) < 0.3 * h && Math.abs(b.w) < 1.5) { still += h; if (still > maxStall) { W.rej.stall++; return null; } } else still = 0;
      const hit = W.P.landed(b);
      if (hit) return { b, xy, evs, fl, fo, hit };
      if (b.y < y1) return { b, xy, evs, fl, fo, hit: null };
      if (b.y < W.P.killY) return null;
    }
    return null;
  }
  // the real board's flaps follow the recorded swing while a planned token replays its run (a per-scene hook on this
  // scene's own Phys: after the engine's replay step, the flaps the run had in motion take their recorded state)
  function hook(phys) {
    if (phys._khook) return;
    phys._khook = true;
    const base = AF.Phys.prototype.follow;
    phys.follow = function (b, dt) {
      const P = b.path; base.call(this, b, dt);
      if (!P || !P.fo || !P.mf) return;
      const f = b.pt / P.h, i = Math.min(P.n - 1, Math.floor(f)), u = Math.max(0, Math.min(1, f - i)) * P.h, F = P.mf, D = P.fd;
      for (let j = P.fo[i], e = P.fo[i + 1]; j < e; j += 3) { const c = F[D[j]].c; c.a = D[j + 1] + D[j + 2] * u; c.w = D[j + 2]; }
    };
  }
  function* planGen(W, st, k, o) {
    const B2 = W.B2, h = 0.006, cut = o.cut ?? 4 * B2.DY, KC = o.k ?? 6, KF = o.kf ?? 14, yL = B2.fieldBottom, maxN = Math.ceil((o.maxT ?? 7) / h), slow = o.slow ?? 0.12;
    // aim for the slot's middle; a slot at the core's edge aims a touch inward (a lean past it only finds a filler slot)
    const tx = B2.binX(k) + (k === 0 ? 0.06 : k === B2.nb - 1 ? -0.06 : 0) * B2.scale;
    let budget = o.budget;
    const x0 = st.x, y0 = st.y, aim = (y) => (y <= yL ? tx : tx + (x0 - tx) * Math.pow(clamp((y - yL) / Math.max(1e-6, y0 - yL)), 1.3));
    function* go(s, sn) {
      const fin = s.y - cut < yL + 0.5, cands = [];
      for (let t = 0, n = fin ? KF : KC; t < n && budget > 0; t++) {
        budget--;
        restore(W, sn);
        const b = { ...s, hits: [], spins: [], rng: U.rng((W.prand() * 4294967296) >>> 0) };
        const r = runW(W, b, fin ? -1e9 : s.y - cut, maxN, h, o.maxStall ?? 0.9, !!o.walls);
        yield;
        if (!r) continue;
        if (r.hit) { if (r.hit[0] === W.B2.lander && r.hit[1] === k) return [r]; continue; }   // (a filler slot past the side is a miss)
        if (!fin) cands.push({ r, sn: snap(W), d: Math.abs(r.b.x - aim(r.b.y)) + slow * (r.xy.length / 3) * h });
      }
      cands.sort((p, q) => p.d - q.d);
      for (const c of cands.slice(0, 4)) { if (budget <= 0) break; const rest = yield* go(c.r.b, c.sn); if (rest) return [c.r, ...rest]; }
      return null;
    }
    const s0 = { ...st, vx: (st.vx || 0) + (o.vx || 0), st: 0, sg: o.sg, leanMax: o.leanMax, sy: 99, tx, path: null, landed: null, pin: false, assist: null, alive: true, _p: new Float32Array(2 * st.shape.N) };
    const segs = yield* go(s0, []);
    if (!segs) return null;
    const xy = [st.x, st.y, st.th], evs = [], fd = [], fo = [0];
    for (const g of segs) {
      const base = xy.length / 3 - 1, fb = fd.length;
      for (const e of g.evs) evs.push({ ...e, i: e.i + base });
      for (const v of g.xy) xy.push(v);
      for (const v of g.fo) fo.push(fb + v);
      for (const v of g.fl) fd.push(v);
    }
    fo.push(fd.length);
    const end = segs[segs.length - 1].b;
    return { xy: new Float32Array(xy), n: xy.length / 3, stride: 3, h, evs, ev: 0, k, fd: new Float32Array(fd), fo: Int32Array.from(fo), end: { vx: end.vx, vy: end.vy, w: end.w || 0 } };
  }
  const launch = (j) => {
    const b = j.body; if (!b || !b.alive || j.released) return;
    j.released = true;
    if (j.eng) { j.eng.release(b); return; }
    const P = j.path;
    Object.assign(b, { pin: false, landed: null, x: P.xy[0], y: P.xy[1], th: P.xy[2], vx: 0, vy: 0, path: P, pt: 0 });
    P.ev = 0;
  };
  K.plan = (S, B, src, k, o = {}) => {
    const W = K.world(S, B);
    hook(S.phys);
    const job = { k, ready: false, failed: false, path: null, body: null, released: false, tries: 0, gen: null, o, src, st: B.state(src), W, B };
    job.release = (body) => { job.body = body || job.body; if (job.body) job.body.pin = true; if (job.ready) launch(job); return job; };
    (S._kjobs || (S._kjobs = [])).push(job);
    return job;
  };
  // planner work for this frame: a fixed number of private physics steps (deterministic, whatever the frame rate)
  K.work = (S, budget = Math.round(1500 * Math.min(4, Math.max(0.25, (S.dt || 1 / 60) * 60)))) => {   // keeps pace with scene time at any frame rate
    const Q = S._kjobs; if (!Q || !Q.length) return;
    let used = 0;
    while (Q.length && used < budget) {
      const j = Q[0], W = j.W;
      if (!j.gen) { if (!j.tries) syncRest(W, j.B); j.gen = planGen(W, j.st, j.k, Object.assign({}, TRIES[j.tries++], j.o)); }
      const s0 = W.steps, r = j.gen.next(); used += W.steps - s0 + 1;
      if (!r.done) continue;
      j.gen = null;
      if (r.value) { j.path = r.value; j.path.mf = j.B.flaps; j.ready = true; Q.shift(); if (j.body) launch(j); }
      else if (j.tries >= TRIES.length) {
        // all tries failed (rare): the engine's planner (and its fallback steering) takes over
        Q.shift(); j.failed = true; j.ready = true;
        j.eng = j.B.plan(j.src, j.k);
        if (j.body) launch(j);
      }
    }
  };
  return K;
})();
const K = AF.tokKit;

// ---- s1 ----
const NT = ST.PROMPT.length;
const PITCH = 1.5;                 // token columns in the close-up row (wide enough that neighbours' numbers never meet)
const SC = 2.0;                    // ball size in the close-up (× the board's token radius)
const ID_S = 0.36, NUM_S = 0.22, NUM_LH = 0.25, RING_S = 0.13, RING_GAP = 0.05, BALL_GAP = 0.7;
// where the balls wait above the board (sentence order, roughly over the slots they will find)
const LX = [-4.05, -3.1, -2.15, -1.2, -0.25, 0.7, 1.65, 2.6];
const fmt = (v) => (v < 0 ? '-' : '+') + Math.abs(v).toFixed(2);

// ---- the hand-over: the reply's blinking cursor ----
// The opening's last frame still blinks the "_" after "understand." (its clock is the ChatGPT beat's time, which the
// bridge passes to AF.frame as chatT). The stage doesn't hand chatT to scenes, so s1 keeps the latest one here
// (AF.stage.chatT, if the stage ever sets it itself, is used as is) and draws the cursor in step with it for a moment.
if (!AF._s1ChatT) {
  AF._s1ChatT = true;
  const frame0 = AF.frame;
  AF.frame = function (f) { if (f && typeof f.chatT === 'number') AF.stage.chatT = f.chatT; return frame0.apply(this, arguments); };
}
let CURSOR = null;
function replyCursor() {   // the cursor's box in chat px, as chat.js draws it after the reply's last line
  if (CURSOR) return CURSOR;
  const C = AF.chat, Ly = C.layout(), g = document.createElement('canvas').getContext('2d'), ln = Ly.reply.lines[Ly.reply.lines.length - 1];
  g.font = `${Ly.reply.px}px ${C.FONT}`;
  return (CURSOR = { x: ln.x + (ln.text ? g.measureText(ln.text).width + 8 : 0), y: ln.y + 6, w: 22, h: 3.5, color: Ly.reply.color });
}
const cursorOn = (gt) => Math.floor((gt - AF.chat.T.waitAt) / 0.53) % 2 === 0;

// the timeline (scene seconds)
const T = {
  fade: 0.35,        // chat parts start fading, post comes in
  push: 1.9,         // camera pushes in on the question
  gap: 2.2,          // tokens split (gaps open)
  ids: 2.75,         // ids type on
  even: 3.9,         // tokens spread to columns; camera to the first token
  seq0: 5.1, seqK: 0.9,          // first token: id → vector → bumps (close-up)
  pan: 8.95, panD: 2.85,         // camera pans along the row …
  fast: 7.9, fastK: 0.42,        // … while the other seven form, quicker, each as the camera reaches it
  line: 12.1,        // pull back: board appears, balls line up, words back into the line
  look: 15.15,       // push in on the first ball
  d1: 15.9,          // first drop (slow motion, followed)
  back: 18.8,        // pull back to the whole board, speed back up
  d2: 19.2, dGap: 1.2,
};
const SEC = 32;

// one token's id → vector → ball sequence, from its start t0, time scale f (1 = close-up)
function seq(t0, f) {
  return {
    unfold: t0, unfoldS: 0.07 * f, typeD: 0.14 * f,      // the vector is typed out under the id, row by row
    circle: t0 + 0.65 * f, circleD: 0.5 * f,             // a circle is drawn on
    fly: t0 + 1.45 * f, flyS: 0.27 * f, flyD: 0.25 * f, grow: 0.3 * f,   // numbers fly to their bumps, one at a time
    fill: t0 + 3.85 * f, fillD: 0.35 * f,                // the ball fills (the numbers fade with it)
    id: t0 + 4.2 * f, idD: 0.45 * f,                     // its id drops onto it
    end: t0 + 4.65 * f,
  };
}
const SEQ_LEN = 4.65;

// where one token's vector goes: the 8 numbers typed in a column under its id, a slot for each just beyond its bump on
// the ball, and the order (and sideways bow) in which they fly there, one at a time, so that a flying number never
// crosses one still in the column or one already in its slot, and stays inside its own column of the row
const tbox = (str, x, y, size) => ({ x, y, hw: (AF.measure(str, 'mono', 400) * size) / 2, hh: size * 0.42 });
const hits = (a, b, m = 0.025) => Math.abs(a.x - b.x) < a.hw + b.hw + m && Math.abs(a.y - b.y) < a.hh + b.hh + m;
const BOWS = [0, 0.14, -0.14, 0.28, -0.28, 0.42, -0.42];
function vecLayout(tok, cx, yCol, yBall) {
  const sh = tok.shape, co = Math.cos(tok.th), si = Math.sin(tok.th), N = sh.N, lim = PITCH / 2 - 0.03;
  const rows = tok.vecS.map((str, k) => tbox(str, cx, yCol - k * NUM_LH, NUM_S));
  const slots = tok.vecS.map((str, k) => {
    const ph = sh.phi(k), j = ((Math.round((ph / TAU) * N) % N) + N) % N, ang = ph + tok.th, dx = Math.cos(ang), dy = Math.sin(ang);
    const bx = sh.xs[2 * j] * SC, by = sh.xs[2 * j + 1] * SC, tx = cx + bx * co - by * si, ty = yBall + bx * si + by * co;
    const L = { k, str, dx, dy, tx, ty, size: RING_S, r: 0 };
    L.set = () => { const b = tbox(str, 0, 0, L.size); L.hw = b.hw; L.hh = b.hh; const d = RING_GAP + L.r + L.hw * Math.abs(dx) + L.hh * Math.abs(dy); L.x = tx + dx * d; L.y = ty + dy * d; };
    L.set();
    return L;
  });
  // slots never overlap: push overlapping pairs apart along their rays; a slot that would reach a neighbour's column
  // gets a smaller size instead
  for (let it = 0; it < 80; it++) {
    let moved = false;
    for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) if (hits(slots[a], slots[b], 0.03)) { slots[a].r += 0.01; slots[b].r += 0.01; slots[a].set(); slots[b].set(); moved = true; }
    for (const L of slots) while (Math.abs(L.x - cx) + L.hw > lim && L.size > 0.085) { L.size -= 0.005; L.set(); moved = true; }
    if (!moved) break;
  }
  const used = new Array(8).fill(false), order = [], bow = new Array(8).fill(0), placed = [];
  const pathOK = (k, bw) => {
    const r0 = rows[k], L = slots[k];
    for (let q = 0; q <= 16; q++) {
      const e = ease.io(q / 16), b = tbox(L.str, lerp(r0.x, L.x, e) + Math.sin(e * Math.PI) * bw, lerp(r0.y, L.y, e), lerp(NUM_S, L.size, e));
      if (Math.abs(b.x - cx) + b.hw > lim) return false;
      for (let j = 0; j < 8; j++) if (!used[j] && j !== k && hits(b, rows[j])) return false;
      for (const p of placed) if (hits(b, p)) return false;
    }
    return true;
  };
  let tries = 0;
  const dfs = () => {
    if (order.length === 8) return true;
    if (++tries > 6000) return false;
    for (let k = 7; k >= 0; k--) if (!used[k]) for (const bw of BOWS) if (pathOK(k, bw)) {
      used[k] = true; order.push(k); bow[k] = bw; placed.push(slots[k]);
      if (dfs()) return true;
      used[k] = false; order.pop(); placed.pop();
    }
    return false;
  };
  const ok = dfs();
  const idx = new Array(8);
  (ok ? order : [7, 6, 5, 4, 3, 2, 1, 0]).forEach((k, n) => { idx[k] = n; });
  return { rows, slots, bow, idx, ok };   // (ok false: never seen; the numbers then fade across instead of flying)
}

// a lumpy outline (shape in body frame) stroked at (x, y), angle th, scale sc
const PTS = new Float32Array(128);
function strokeShape(R, x, y, th, sh, sc, o) {
  const c = R.ctx, ppu = R.ppu, N = sh.N, xs = sh.xs, co = Math.cos(th), si = Math.sin(th), sx = R.X(x), sy = R.Y(y);
  for (let i = 0; i < N; i++) { const px = xs[2 * i] * sc, py = xs[2 * i + 1] * sc; PTS[2 * i] = sx + (px * co - py * si) * ppu; PTS[2 * i + 1] = sy - (px * si + py * co) * ppu; }
  c.save(); c.globalAlpha = clamp(o.alpha ?? 1); c.strokeStyle = o.color || AF.COL.text; c.lineWidth = o.px ?? 1.5; c.lineJoin = 'round';
  c.beginPath();
  c.moveTo((PTS[2 * (N - 1)] + PTS[0]) / 2, (PTS[2 * (N - 1) + 1] + PTS[1]) / 2);
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; c.quadraticCurveTo(PTS[2 * i], PTS[2 * i + 1], (PTS[2 * i] + PTS[2 * j]) / 2, (PTS[2 * i + 1] + PTS[2 * j + 1]) / 2); }
  c.closePath(); c.stroke(); c.restore();
}

// the end state, rebuilt from scratch (the next scene starts from it)
AF.ends = AF.ends || {};
AF.ends.s1 = (S) => {
  const B = K.board(S, { field: AF.FIELD.level });
  const L = K.line(S, B);
  L.set(ST.PROMPT, 'normal', { instant: true });
  L.add(ST.GIBBERISH, { style: 'normal', instant: true, stagger: 0 });
  L.snap();
  const toks = K.restTokens(S, B, ST.PROMPT.map((p, i) => ({ id: p.id, k: B.slotOf(ST.GIBBERISH[i]), wn: i })));
  S.cam.set(K.stdView(B));
  return { B, L, toks };
};

const DEF = AF.scene({
  id: 's1', title: 'Tokens', sec: SEC, order: 1,
  enter(S) {
    const B = (S.B = K.board(S, { field: AF.FIELD.level }));
    B.alpha = 0; B.labelAlpha = 0;
    const L = (S.L = K.line(S, B));
    L.set(ST.PROMPT, 'lit', { instant: true });
    const n0 = (S.n0 = L.count);
    L.add(ST.GIBBERISH, { hidden: true, style: 'normal' });   // their places are kept, so the question never moves
    L.snap();
    const yW = (S.yW = L.pos(0, true).baseline);
    const yId = (S.yId = yW - 0.56), yCol = (S.yCol = yId - 0.42), yBall = (S.yBall = yCol - 7 * NUM_LH - BALL_GAP);

    // camera: the view in which the question, at line size, sits exactly on its pixels in the chat picture (for the
    // screen as it is now: re-derived if the screen turns while the chat is still up)
    const left0 = L.pos(0, true).left;
    S.chatCam = () => {
      const R = S.R, cr = S.chat.rect(), CL = AF.chat.layout();
      const ppu0 = (CL.ask.px * cr.w / AF.chat.LW) / ST.LINE.size;
      const sx = cr.x + (CL.ask.x * cr.w) / AF.chat.LW, sy = cr.y + (CL.ask.y * cr.h) / AF.chat.LH;
      return { x: left0 - (sx - R.W / 2) / ppu0, y: yW + (sy - R.H / 2) / ppu0, span: R.H / ppu0 };
    };
    S.cam.set(S.chatCam());
    S.post.amount = 0;
    S.chatA = { bg: 1, greet: 1, bubble: 1, reply: 1, box: 1 };
    S.chat.tokens(ST.PROMPT).forEach((bx, i) => L.place(i, bx, { hold: true }));
    L.fromChat = 1;

    // word layouts: the line (targets), small gaps (tokens), columns (one per token)
    const ws = ST.PROMPT.map((p, i) => L.pos(i, true).w), GAP = 0.3, tot = ws.reduce((a, b) => a + b, 0) + GAP * (NT - 1);
    const colX = (S.colX = ST.PROMPT.map((p, i) => (i - (NT - 1) / 2) * PITCH));
    S.lay = { line: ST.PROMPT.map((p, i) => L.pos(i, true).left), gap: [], col: colX.map((x, i) => x - ws[i] / 2) };
    { let x = -tot / 2; ws.forEach((w) => { S.lay.gap.push(x); x += w + GAP; }); }

    // the tokens: bodies from the start (pinned, invisible until their outline fills)
    S.toks = ST.PROMPT.map((p, i) => {
      // turned so that bump 0 (the last number to fly: the column empties from the bottom) points up: the numbers then
      // fill the ring round from beside the top, and each flies a clear chord through the empty middle
      // (the nearest such angle whose flights the layout can make crossing-free)
      const tok = S.token({ id: p.id, x: colX[i], y: yBall, th: Math.PI / 2 - AF.tokOff(p.id), R: B.tokenR, pin: true, alpha: 0, scale: SC, idAlpha: 0 });
      tok.wn = i;
      tok.vecS = tok.vec.map(fmt);
      tok.grow = new Float32Array(8);
      const th0 = tok.th;
      for (const d of [0, 0.07, -0.07, 0.14, -0.14, 0.21, -0.21, 0.3, -0.3, 0.4, -0.4]) { tok.th = th0 + d; tok.vl = vecLayout(tok, colX[i], yCol, yBall); if (tok.vl.ok) break; }
      return tok;
    });

    // every fall is planned from the start, from the lineup (nothing touches the level flaps before the drops, so the
    // plans hold); the work is spread over the first seconds
    const LY = K.lineupY(B);
    S.jobs = S.toks.map((tok, i) => K.plan(S, B, { kind: 1, tok: tok.tok, x: LX[i], y: LY, th: tok.th, R: B.tokenR }, B.slotOf(ST.GIBBERISH[i]), { maxStall: i === 0 ? 0.6 : 0.9 }));   // (the first, seen close in slow motion, must never look stuck)

    // 1. the chat dissolves; the question's words stay and take the warm glow
    S.at(T.fade, () => {
      S.anim(1.4, (k) => { S.post.amount = k; }, ease.io);
      S.anim(0.9, (k) => { S.chatA.box = S.chatA.greet = S.chatA.reply = 1 - k; }, ease.sine);
      S.anim(1.1, (k) => { S.chatA.bg = 1 - k; }, ease.sine);
      L.settle({ dur: 1.3 });
    });
    S.at(T.fade + 0.45, () => S.anim(1.0, (k) => { S.chatA.bubble = 1 - k; }, ease.sine));
    S.at(T.fade + 0.65, () => S.anim(1.1, (k) => { L.fromChat = 1 - k; }, ease.io));
    // 2. push in on the question; it splits into tokens; ids type on
    const C1 = { x: 0, y: yW - 1.1, w: 9.7, h: 4.6 };
    S.at(T.push, () => S.cam.to(C1, 1.7, ease.io));
    S.at(T.gap, () => S.postTo({ trail: 0 }, 0.6));   // no afterglow while numbers fly and the camera pans (it smears text)
    // 3. columns; close-up on the first token, then a pan along the row while the others form
    // (on a wide screen the close-up shows several columns: keep the row's ends near the screen's edges). The framing
    // is worked out for the screen's shape when each move starts, and again if the screen turns (see update).
    const cuTop = yW + 0.6, cuBot = yBall - 0.95, cuH = cuTop - cuBot, rowL = colX[0] - PITCH / 2, rowR = colX[NT - 1] + PITCH / 2;
    S.cu = (aspect) => {
      const hw = (Math.max(cuH, 3.0 / aspect) * aspect) / 2, wide = hw > PITCH;
      const CU = (x) => ({ x, y: (cuTop + cuBot) / 2, w: 3.0, h: cuH });
      const px0 = wide ? Math.max(colX[0], rowL - 0.2 + hw) : colX[0], px1 = Math.max(px0, wide ? Math.min(colX[NT - 1], rowR + 0.2 - hw) : colX[NT - 1]);
      return { first: CU(px0), last: CU(px1), px0, px1 };
    };
    const { px0, px1 } = S.cu(S.cam.aspect);   // (the pan's timing, below, is set once from the screen's shape at the start)
    S.at(T.even, () => S.cam.to(S.cu(S.cam.aspect).first, 1.7, ease.io));
    S.at(T.pan, () => S.cam.to(S.cu(S.cam.aspect).last, T.panD, ease.sine));
    S.asp = S.cam.aspect;
    // each of the other tokens starts as the pan brings it to the middle of the view (its bumps grow there)
    const fk = T.fastK, len = SEQ_LEN * fk, lead = 1.3;
    S.seq = [seq(T.seq0, T.seqK)];
    for (let i = 1, t0 = 0; i < NT; i++) {
      const p = px1 - px0 < 0.05 ? (i - 1) / (NT - 2) : clamp((colX[i] - px0) / (px1 - px0));
      const tc = Math.min(T.pan + (T.panD * Math.acos(1 - 2 * p)) / Math.PI, T.pan + T.panD - 0.5);
      t0 = clamp(tc - lead, i === 1 ? T.fast : t0 + 0.22, T.line - 0.1 - len - (NT - 1 - i) * 0.22);
      S.seq.push(seq(t0, fk));
    }
    // 4. pull back to the whole board; words back into the line; balls line up under it
    S.at(T.line, () => {
      S.cam.to(K.stdView(B), 2.8, ease.io);
      L.settle({ dur: 1.6, stagger: 0.035 });
      for (let i = 0; i < NT; i++) { L.style(i, 'normal'); L.hl(i, 1.2); }
      S.toks.forEach((tok, i) => {
        const x0 = tok.x, y0 = tok.y;
        S.anim(1.9, (k) => { tok.x = lerp(x0, LX[i], k); tok.y = lerp(y0, LY, k) + Math.sin(k * Math.PI) * 0.25; tok.scale = lerp(SC, 1, k); }, ease.io);
      });
    });
    S.at(T.line + 0.5, () => S.anim(1.6, (k) => { B.alpha = k; }, ease.sine));
    S.at(T.line + 1.4, () => S.anim(1.2, (k) => { B.labelAlpha = k; }, ease.sine));
    S.at(T.line + 2.2, () => S.postTo({ trail: AF.POST_DEFAULT.trail }, 1));
    // 5. the first ball: close, slow; it lands on a level flap, rocks, rolls and tips off
    S.at(T.look, () => { K.follow(S, S.toks[0], { w: 2.6, h: 3.0, dy: -0.45, dur: 1.2, lam: 5, x1: B.left - B.ext, x2: B.right + B.ext }); S.postTo({ trail: 0 }, 0.6); });
    S.at(T.d1 - 0.05, () => { S.phys.speed = 1.5; });
    S.at(T.d1, () => S.jobs[0].release(S.toks[0]));
    S.at(T.back, () => {
      K.unfollow(S, K.stdView(B), 2.3, ease.io);
      S.anim(1.4, (k) => { S.phys.speed = lerp(1.5, 4.2, k); }, ease.sine);
      S.postTo({ trail: AF.POST_DEFAULT.trail }, 1.5);
    });
    for (let i = 1; i < NT; i++) S.at(T.d2 + (i - 1) * T.dGap, () => S.jobs[i].release(S.toks[i]));
    // 6. each landing lights its slot and writes its word after the question
    B.onLand = (b, k) => {
      if (b.wn === undefined || b.wrote) return;
      b.wrote = true;
      L.text(n0 + b.wn, B.labels[k].t).reveal(n0 + b.wn, { from: { x: B.binX(k), y: B.bottom + 1 } });
      K.land(S, b, K.restPose(B, b.tok, k));
    };
  },
  update(S, t, dt) {
    K.work(S);
    K.followStep(S, dt);
    // the screen turned (phone rotated, window resized): re-frame whatever the camera is doing now for the new shape.
    // Later views (the whole board, the follow) are fitted by width and height and need nothing.
    if (Math.abs(S.cam.aspect - S.asp) > 1e-3) {
      S.asp = S.cam.aspect;
      if (t < T.push) S.cam.set(S.chatCam());
      else if (t >= T.even && t < T.pan) S.cam.to(S.cu(S.asp).first, clamp(T.even + 1.7 - t, 0.35, 1.0), ease.out);
      else if (t >= T.pan && t < T.line) S.cam.to(S.cu(S.asp).last, Math.max(0.35, T.pan + T.panD - t), ease.out);
    }
    // the last slot lights finish fading before the end (the end state, rebuilt by the next scene, has none)
    if (t > SEC - 0.8) for (let k = 0; k < S.B.nb; k++) S.B.glow[k] = Math.max(0, S.B.glow[k] - dt * 1.6);
    const L = S.L;
    // the question's words: line → tokens with gaps → columns (held there until the pull back)
    if (t >= T.gap && t < T.line) {
      const kg = ease.io(clamp((t - T.gap) / 0.9)), kc = ease.io(clamp((t - T.even) / 1.2)), lay = S.lay;
      for (let i = 0; i < NT; i++) L.place(i, { x: lerp(lerp(lay.line[i], lay.gap[i], kg), lay.col[i], kc), y: S.yW, size: ST.LINE.size }, { hold: true });
    }
    // the balls fill in once all their bumps have grown; their id lands on them
    if (t < T.line + 0.1) for (let i = 0; i < NT; i++) {
      const q = S.seq[i], tok = S.toks[i];
      tok.alpha = ease.io(clamp((t - q.fill) / q.fillD));
      tok.idAlpha = U.smooth((t - q.id - q.idD * 0.7) / (q.idD * 0.3));
    }
  },
  under(S, R) {
    const A = S.chatA;
    if (A.bg > 0.003 || A.bubble > 0.003 || A.reply > 0.003) S.chat.draw(R, { parts: { bg: A.bg, greet: A.greet, bubble: A.bubble, ask: 0, reply: A.reply, box: A.box } });
    // the reply's cursor keeps blinking on the opening's clock for a moment after the hand-over, then fades
    const ca = A.reply * (1 - U.smooth((S.t - 0.3) / 0.2)), gt = typeof AF.stage.chatT === 'number' ? AF.stage.chatT : AF.chat.SEC + S.t;
    if (ca > 0.003 && cursorOn(gt)) {
      const C = AF.chat, r = S.chat.rect(), cb = replyCursor(), c = R.ctx;
      c.save(); c.setTransform((R.dpr * r.w) / C.LW, 0, 0, (R.dpr * r.h) / C.LH, R.dpr * r.x, R.dpr * r.y);
      c.globalAlpha = ca; c.fillStyle = cb.color; c.fillRect(cb.x, cb.y, cb.w, cb.h); c.restore();
    }
  },
  draw(S, R) {
    const t = S.t;
    if (t < T.ids || t > T.line + 0.2) return;
    const L = S.L, ppu = R.ppu, lw = clamp(0.022 * ppu, 1.1, 3.2);
    for (let i = 0; i < NT; i++) {
      const q = S.seq[i], tok = S.toks[i], wp = L.pos(i);
      if (!wp || !R.inView(wp.x, S.yCol - 1, 3)) continue;
      // the id, typed like a terminal, until it drops onto its ball
      const idS = String(tok.tok), ti = T.ids + i * 0.09, nC = Math.floor(clamp((t - ti) / 0.05, 0, idS.length));
      const kId = clamp((t - q.id) / q.idD);
      if (nC > 0 && kId < 1) {
        const e = ease.io(kId), x = lerp(wp.x, tok.x, e), y = lerp(S.yId, tok.y, e);
        const rb = tok.shape.R * SC, size = lerp(ID_S, Math.min(rb * 0.95, (rb * 1.62) / Math.max(1, AF.measure(idS, 'mono', 400))), e);
        const typing = nC < idS.length || t - ti < idS.length * 0.05 + 0.35;
        R.text(idS.slice(0, nC) + (typing && Math.floor(t / 0.12) % 2 === 0 ? '_' : ''), x, y, { size, font: 'mono', align: 'center', base: 'middle', color: AF.COL.sub, alpha: 1 - U.smooth((kId - 0.7) / 0.3), glow: 0.3, rot: -tok.th * e });
      }
      // the circle, drawn on, then bent bump by bump as each number arrives
      const kc = clamp((t - q.circle) / q.circleD), fill = clamp((t - q.fill) / q.fillD);
      if (kc > 0 && fill < 1) {
        const g = tok.grow; let any = false;
        for (let k = 0; k < 8; k++) { g[k] = ease.out(clamp((t - (q.fly + tok.vl.idx[k] * q.flyS + q.flyD)) / q.grow)); if (g[k] > 0) any = true; }
        const oa = (1 - ease.io(fill)) * 0.95;
        if (!any) {
          const c = R.ctx, r = tok.shape.R * SC * ppu, a0 = -Math.PI / 2 - tok.th;
          c.save(); c.globalAlpha = oa; c.strokeStyle = AF.COL.text; c.lineWidth = lw; c.beginPath(); c.arc(R.X(tok.x), R.Y(tok.y), r, a0, a0 + TAU * ease.io(kc)); c.stroke(); c.restore();
        } else {
          const sh = AF.tokenShape(tok.vec.map((v, k) => v * g[k]), { R: tok.shape.R, off: tok.shape.off });
          strokeShape(R, tok.x, tok.y, tok.th, sh, SC, { alpha: oa, px: lw, color: AF.COL.text });
        }
      }
      // the vector: typed out row by row under the id; then the numbers fly, one at a time and never across another,
      // each to the spot beyond its bump, which grows under it; they stay there until the ball fills
      if (t >= q.unfold && fill < 1) {
        const vl = tok.vl, ringA = 1 - ease.io(fill);
        for (let k = 0; k < 8; k++) {
          const kt = (t - (q.unfold + k * q.unfoldS)) / q.typeD; if (kt <= 0) continue;
          const r0 = vl.rows[k], Ls = vl.slots[k], g = tok.grow[k], kf = clamp((t - (q.fly + vl.idx[k] * q.flyS)) / q.flyD);
          if (kf <= 0) {   // in the column, typed on like a terminal
            const str = tok.vecS[k].slice(0, Math.max(1, Math.ceil(clamp(kt) * tok.vecS[k].length)));
            R.text(str, r0.x - r0.hw + (AF.measure(str, 'mono', 400) * NUM_S) / 2, r0.y, { size: NUM_S, font: 'mono', align: 'center', base: 'middle', color: AF.COL.text, glow: kt < 1 ? 0.7 : 0.2 });
            continue;
          }
          if (!vl.ok) {   // (fallback, never seen: fade across instead of flying)
            if (kf < 1) R.text(tok.vecS[k], r0.x, r0.y, { size: NUM_S, font: 'mono', align: 'center', base: 'middle', color: AF.COL.text, alpha: 1 - kf });
            R.text(tok.vecS[k], Ls.x, Ls.y, { size: Ls.size, font: 'mono', align: 'center', base: 'middle', color: AF.COL.text, alpha: kf * ringA });
            continue;
          }
          const e = ease.io(kf), x = lerp(r0.x, Ls.x, e) + Math.sin(e * Math.PI) * vl.bow[k], y = lerp(r0.y, Ls.y, e);
          const a = kf < 1 ? 1 : ringA * (0.6 + 0.4 * (1 - g)), glow = kf < 1 ? 1 : 0.2 + 0.8 * (1 - g);
          if (g > 0 && g < 1) R.glow(Ls.tx, Ls.ty, 0.2 * (SC / 2.2), { alpha: 0.5 * Math.sin(g * Math.PI) });
          R.text(tok.vecS[k], x, y, { size: lerp(NUM_S, Ls.size, e), font: 'mono', align: 'center', base: 'middle', color: AF.COL.text, alpha: a, glow });
        }
      }
    }
    // faint underlines mark each token while the question splits
    const ul = clamp((t - T.gap) / 0.5) * (1 - clamp((t - T.even) / 0.6));
    if (ul > 0.01) for (let i = 0; i < NT; i++) { const p = L.pos(i); R.line(p.left - 0.02, S.yW - 0.12, p.left + p.w + 0.02, S.yW - 0.12, { color: AF.COL.mute, px: 1.2, alpha: 0.7 * ul }); }
  },
});
DEF.vecLayout = vecLayout;   // (for the headless overlap check)
})();
