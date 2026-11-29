// s3 inference: the same question drops again, now through the trained field. Its tokens lift out of the line as the
// same lumpy balls, line up above the board and fall one after another; the coloured flaps steer each one to a slot,
// and the slots read a natural answer, written after the question.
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

// ---- s3 ----
const NT = ST.PROMPT.length;
const LX = ST.PROMPT.map((p, i) => (i - (NT - 1) / 2) * 1.1);   // the lineup above the board, one ball per token (clear of the sides)
const T = {
  reserve: 0.15,     // the answer's places are kept in the line (it makes room, moving up a line)
  lift: 1.0, liftGap: 0.12,   // tokens lift out of the question's words
  look: 2.55,        // push in on the first ball
  d1: 3.15,          // first drop: close and slower, the coloured flaps guiding it
  back: 6.0,         // pull back, speed back up
  d2: 6.35, dGap: 0.8,
};
const SEC = 16;

// s2's end state (fallback: build it): the main board with the trained field at rest, no tokens, the prompt in the line
function fromS2(S) {
  let E = null;
  if (AF.ends && typeof AF.ends.s2 === 'function') { try { E = AF.ends.s2(S) || null; } catch (e) { console.error('s3: AF.ends.s2 failed', e); E = null; } }
  let B = (E && (E.B || E.board)) || S.boards[0], L = (E && (E.L || E.line)) || S.lines[0];
  if (!B) { B = K.board(S, { field: AF.FIELD.trained }); S.cam.set(K.stdView(B)); }
  if (!L) { L = K.line(S, B); L.set(ST.PROMPT, 'normal', { instant: true }); }
  if (!E) S.cam.set(K.stdView(B));
  return { B, L, E };
}

AF.ends = AF.ends || {};
AF.ends.s3 = (S) => {
  const B = K.board(S, { field: AF.FIELD.trained });
  const L = K.line(S, B);
  L.set(ST.PROMPT, 'normal', { instant: true });
  L.add(ST.ANSWER, { style: 'lit', instant: true, stagger: 0 });
  L.snap();
  const toks = K.restTokens(S, B, ST.PROMPT.map((p, i) => ({ id: p.id, k: B.slotOf(ST.ANSWER[i]), wn: i })));
  S.cam.set(K.stdView(B));
  return { B, L, toks };
};

AF.scene({
  id: 's3', title: 'Inference', sec: SEC, order: 3,
  enter(S) {
    const { B, L } = fromS2(S);
    S.B = B; S.L = L;
    B.stopTraining(); B.memory = 0; B.nudge = 0;
    if (L.count > NT) L.clear(NT);
    const n0 = (S.n0 = NT), LY = K.lineupY(B);
    const ths = ST.PROMPT.map(() => S.rand(0, TAU));
    // plan every fall now (the field is at rest, so the plans hold); each ball replays its run when it drops
    S.jobs = ST.PROMPT.map((p, i) => K.plan(S, B, { kind: 1, tok: p.id, x: LX[i], y: LY, th: ths[i], R: B.tokenR }, B.slotOf(ST.ANSWER[i]), { maxStall: i === 0 ? 0.6 : 0.9 }));
    S.toks = [];
    // 1. the answer's places are kept (hidden), so its words appear in sentence order; the tokens lift out of the line
    S.at(T.reserve, () => L.add(ST.ANSWER, { hidden: true, style: 'lit' }));
    ST.PROMPT.forEach((p, i) => S.at(T.lift + i * T.liftGap, () => {
      L.hl(i, 1);
      const tok = S.tokenFromWord(L, i, { id: p.id, R: B.tokenR, to: { x: LX[i], y: LY }, th: ths[i], hideWord: false, dur: 0.95, arc: 0.45 });
      tok.wn = i; S.toks[i] = tok;
    }));
    // 2. the first ball, close and a little slow, steered by the coloured flaps
    S.at(T.look, () => { K.follow(S, S.toks[0], { w: 3.0, h: 3.4, dy: -0.5, dur: 1.1, lam: 5, x1: B.left - B.ext, x2: B.right + B.ext }); S.postTo({ trail: 0 }, 0.6); });
    S.at(T.d1 - 0.05, () => { S.phys.speed = 1.8; });
    S.at(T.d1, () => S.jobs[0].release(S.toks[0]));
    S.at(T.back, () => {
      K.unfollow(S, K.stdView(B), 2.0, ease.io);
      S.anim(1.2, (k) => { S.phys.speed = lerp(1.8, 4.2, k); }, ease.sine);
      S.postTo({ trail: AF.POST_DEFAULT.trail }, 1.5);
    });
    // 3. the rest, quicker: it knows where they go
    for (let i = 1; i < NT; i++) S.at(T.d2 + (i - 1) * T.dGap, () => S.jobs[i].release(S.toks[i]));
    // each landing writes its word after the question, lit, in its own place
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
    // the last slot lights finish fading before the end (the end state, rebuilt by the next scene, has none)
    if (t > SEC - 0.8) for (let k = 0; k < S.B.nb; k++) S.B.glow[k] = Math.max(0, S.B.glow[k] - dt * 1.6);
  },
});
})();
