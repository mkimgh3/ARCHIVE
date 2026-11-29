// Headless engine tests. Needs the dev server on :8765 (python3 -m http.server 8765 in ai-intro/after).
const { chromium } = require('playwright');
const OUT = process.env.OUT || require('path').join(require('os').tmpdir(), 'plinko-shots'); require('fs').mkdirSync(OUT, { recursive: true });
const results = {}; let fails = 0;
const check = (name, ok, info) => { results[name] = { ok, ...info }; if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + name, JSON.stringify(info)); };
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto('http://localhost:8765/dev.html?s=s0&hud=0&pause=1');
  await page.waitForFunction(() => window.AFdev && window.AFdev.ready, null, { timeout: 20000 });
  await page.evaluate(() => document.fonts.ready);

  // 1. lumpy token on a perfectly level flap
  const lumpy = await page.evaluate(() => {
    const ids = []; for (let i = 0; i < 30; i++) ids.push(AF.util.hash(i, 7) % 50000);
    const DX = 10 / 26, hl = DX * 0.24, h = DX * 0.05, R = DX * 0.17;
    const run = (o) => {
      const P = new AF.Phys({ seed: o.seed });
      P.scat = 0; P.unstick = o.unstick;
      const B = o.hinged ? new AF.Board(new AF.Phys(), {}) : null;   // to borrow the board's spring constants
      const c = P.fin(0, 0, 0, { hl, h, hinged: o.hinged });
      if (B) Object.assign(c, { K: B.flaps[0].c.K, C: B.flaps[0].c.C, I: B.flaps[0].c.I });
      const b = o.circle ? P.ball({ x: 0, y: h + R + 0.2, r: R }) : P.token({ id: o.id, x: 0, y: h + R * 1.3 + 0.2, th: o.th, R });
      for (let f = 1; f <= 120; f++) { P.run(1 / 60); if (b.y < -0.15) return f / 60; }
      return null;
    };
    const out = {};
    for (const [name, cfg] of Object.entries({ hingedPure: { hinged: true, unstick: false }, fixedPure: { hinged: false, unstick: false }, fixedDefault: { hinged: false, unstick: true } })) {
      const ts = [];
      for (const id of ids) for (const th of [0, 1.6, 3.2, 4.8]) ts.push(run({ ...cfg, id, th, seed: id }));
      const off = ts.filter((t) => t !== null).sort((a, b) => a - b);
      out[name] = { n: ts.length, leftWithin2s: off.length, medianS: +(off[off.length >> 1] || 0).toFixed(3), maxS: +(off[off.length - 1] || 0).toFixed(3) };
    }
    out.circleFixed = run({ circle: true, hinged: false, unstick: false, seed: 1 });
    out.circleHinged = run({ circle: true, hinged: true, unstick: false, seed: 1 });
    return out;
  });
  check('lumpy token leaves a level hinged board flap within 2 s (no randomness, no unstick)', lumpy.hingedPure.leftWithin2s === lumpy.hingedPure.n, lumpy.hingedPure);
  check('lumpy token leaves a level fixed flap within 2 s (defaults)', lumpy.fixedDefault.leftWithin2s === lumpy.fixedDefault.n, lumpy.fixedDefault);
  check('info: shape alone on a fixed flap (no unstick)', true, lumpy.fixedPure);
  check('a circle dropped dead-centre sits (fixed and hinged)', lumpy.circleFixed === null && lumpy.circleHinged === null, { circleFixed: lumpy.circleFixed, circleHinged: lumpy.circleHinged });

  // 2. planned landings through the stage (10 trials, both fields, random starts)
  await page.evaluate(() => {
    AF.scene({ id: 'tplan', dev: true, sec: 30, enter(S) {
      const p = S.params || window.__tp;
      const B = (S.B = S.board({ field: p.trained ? AF.FIELD.trained : AF.FIELD.level }));
      S.tok = S.token({ id: p.id, x: B.left + 0.8 + S.rng() * 8.4, y: B.spawnY, th: S.rng() * 6.28, R: B.tokenR, pin: true });
      S.job = B.drop(S.tok, p.k);
      S.result = null;
      B.onLand = (b, k) => { if (b === S.tok && S.result === null) S.result = { k, t: S.t }; };
      S.rain({ board: B, rate: 40 });
    } });
  });
  const plans = [];
  const SL = await page.evaluate(() => AF.STORY.SLOTS);
  for (let i = 0; i < 10; i++) {
    const p = { id: 3000 + i * 131, k: [1, 5, 3, 7, 9, 11, 13, 15, 0, 8][i], trained: i % 3 !== 2 };
    const r = await page.evaluate((p) => {
      window.__tp = p; AF.stage.seed = 100 + p.id;
      AFdev.go('tplan', 0);
      const S = AFdev.S(); let readyAt = null;
      for (let f = 0; f < 60 * 15 && !S.result; f++) { AFdev.step(1); if (readyAt === null && S.job.ready) readyAt = S.t; }
      return { want: p.k, got: S.result ? S.result.k : null, readyAt: readyAt && +readyAt.toFixed(2), landAt: S.result && +S.result.t.toFixed(2), fallback: S.job.failed, tries: S.job.tries, trained: p.trained };
    }, p);
    r.word = SL[r.want]; plans.push(r);
  }
  const okPlans = plans.filter((r) => r.got === r.want).length;
  check('planned token lands in the requested slot (10 trials)', okPlans === 10, { ok: okPlans, fallbacks: plans.filter((r) => r.fallback).length, maxPlanS: Math.max(...plans.map((r) => r.readyAt)), maxLandS: Math.max(...plans.map((r) => r.landAt || 99)), trials: plans });
  await page.screenshot({ path: `${OUT}/test-tplan-phone.png` });

  // 3. determinism: jumping to the same time twice gives the same world
  const det = await page.evaluate(() => {
    AF.stage.seed = 1;
    const snap = () => { const S = AFdev.go('s0', 12) && AFdev.S(); return S.phys.balls.filter((b) => b.kind === 1).map((b) => [b.x.toFixed(5), b.y.toFixed(5), b.th.toFixed(4)].join(',')).join(';'); };
    const a = snap(), b = snap();
    return { same: a === b, tokens: a.split(';').length };
  });
  check('deterministic: go(s0, 12) twice → identical token states', det.same, det);

  // 4. rewind: t going back freezes + fades; going forward again rebuilds and fast-forwards
  const rw = await page.evaluate(() => {
    AFdev.go('s0', 0);
    for (let i = 1; i <= 120; i++) AF.frame({ active: 's0', t: i / 60, dt: 1 / 60, time: i / 60 });
    const before = AF.stage.S.t;
    for (let i = 0; i < 20; i++) AF.frame({ active: 's0', t: 2 - i * 0.05, dt: 1 / 60, time: 3 + i / 60 });
    const frozen = AF.stage.frozen, fade = AF.stage.trFade, tFrozen = AF.stage.S.t;
    AF.frame({ active: 's0', t: 1.2, dt: 1 / 60, time: 4 });
    const rebuiltT = AF.stage.S.t;
    for (let i = 0; i < 30; i++) AF.frame({ active: 's0', t: 1.2 + i / 60, dt: 1 / 60, time: 4 + i / 60 });
    AF.frame({ active: null }); const hidden = AF.stage.R.canvas.style.display;
    AF.frame({ active: 's0', t: 6, dt: 1 / 60, time: 9, sync: true }); const jumped = AF.stage.S.t;
    return { before, frozen, fade: +fade.toFixed(2), tFrozen, rebuiltT: +rebuiltT.toFixed(3), hidden, jumped: +jumped.toFixed(3) };
  });
  check('rewind freezes and fades; forward again rebuilds at t; null hides', rw.frozen && rw.fade > 0.5 && rw.tFrozen === rw.before && Math.abs(rw.rebuiltT - 1.2) < 0.02 && rw.hidden === 'none' && Math.abs(rw.jumped - 6) < 0.02, rw);

  // 4b. chat hand-over: s0b's first frame (post amount 0) vs the opening's own drawGpt at rectFor(W, H)
  const px = await page.evaluate(() => {
    AF.stage.seed = 1; AFdev.go('s0b', 0);
    const R = AF.stage.R, S = AF.stage.S, r = AF.chat.rectFor(R.W, R.H);
    const ref = document.createElement('canvas'); ref.width = R.cw; ref.height = R.ch;
    const g = ref.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, ref.width, ref.height);
    g.setTransform((R.dpr * r.w) / AF.chat.LW, 0, 0, (R.dpr * r.h) / AF.chat.LH, R.dpr * r.x, R.dpr * r.y);
    AF.chat.draw(g, AF.chat.SEC, { cursor: false });
    const y0 = Math.max(0, Math.round(r.y * R.dpr)), h = Math.min(R.ch - y0, Math.round(r.h * R.dpr));
    const a = R.ctx.getImageData(0, y0, R.cw, h).data, b = g.getImageData(0, y0, R.cw, h).data;
    let sum = 0, big = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); sum += d / 3; if (d / 3 > 24) big++; }
    return { meanAbsDiff: +(sum / (a.length / 4)).toFixed(3), pctPixelsOff24: +(100 * big / (a.length / 4)).toFixed(3), postAmount: S.post.amount };
  });
  check('chat hand-over: first frame matches the opening\'s picture at rectFor(W,H)', px.meanAbsDiff < 1.5 && px.postAmount === 0, px);

  // 5. performance: ~800 flaps + 400 rain balls (main thread cost per frame; GPU here is software)
  await page.evaluate(() => {
    AF.scene({ id: 'tperf', dev: true, sec: 60, enter(S) {
      const B = (S.B = S.board({ cols: 27, rows: 31, field: AF.FIELD.trained }));
      S.cam.set({ x: 0, y: 0, w: 10.8, h: B.H + 0.6 });
      S.phys.maxBalls = 2000;
      S.rain({ board: B, rate: 140 });
      S.rain({ board: B, rate: 1, color: '#aab4c8' });
    }, update(S) { const n = S.phys.count(0); S._emitters[0].rate = n < 400 ? 260 : n > 430 ? 0 : 120; } });
  });
  const perf = {};
  for (const [name, vp, dsf] of [['phone390x844@1', { width: 390, height: 844 }, 1], ['phone390x844@2', { width: 390, height: 844 }, 2], ['laptop1440x900@1', { width: 1440, height: 900 }, 1]]) {
    const pg = await browser.newPage({ viewport: vp, deviceScaleFactor: dsf });
    pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await pg.goto('http://localhost:8765/dev.html?s=s0&hud=0&pause=1');
    await pg.waitForFunction(() => window.AFdev && window.AFdev.ready);
    await pg.evaluate(() => {
      AF.scene({ id: 'tperf', dev: true, sec: 60, enter(S) {
        const B = (S.B = S.board({ cols: 27, rows: 31, field: AF.FIELD.trained }));
        S.cam.set({ x: 0, y: 0, w: 10.8, h: B.H + 0.6 });
        S.phys.maxBalls = 2000;
        S.rain({ board: B, rate: 140 });
      }, update(S) { const n = S.phys.count(0); S._emitters[0].rate = n < 400 ? 260 : n > 430 ? 0 : 120; } });
    });
    const r = await pg.evaluate(() => {
      AFdev.pause(); AFdev.go('tperf', 0); AFdev.step(240);   // fill up
      const st = AF.stage.stats, ms = [], step = [], draw = [];
      for (let i = 0; i < 180; i++) {
        const t0 = performance.now(); AFdev.step(1); const dt = performance.now() - t0;
        ms.push(dt); step.push(st.stepMs); draw.push(st.drawMs);
      }
      const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return +b[Math.floor(b.length * p)].toFixed(2); };
      return { flaps: st.flaps, balls: AF.stage.S.phys.count(0), frameMedMs: q(ms, 0.5), frameP95Ms: q(ms, 0.95), stepMedMs: q(step, 0.5), drawMedMs: q(draw, 0.5), dpr: AF.stage.R.dpr };
    });
    // real-time rAF frame rate (includes the software GPU, so pessimistic)
    r.rafFps = await pg.evaluate(() => new Promise((res) => { AFdev.play(); let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else res(+(n / ((performance.now() - t0) / 1000)).toFixed(1)); }; requestAnimationFrame(f); }));
    await pg.screenshot({ path: `${OUT}/test-perf-${name.replace(/[@x]/g, '_')}.png` });
    perf[name] = r; await pg.close();
  }
  const ph = perf['phone390x844@1'];
  check('perf: ~800 flaps + 400 rain, main-thread frame cost (step+draw+post submit)', ph.flaps >= 780 && ph.balls >= 380 && ph.frameMedMs < 16, perf);

  check('no console errors', errors.length === 0, { errors: errors.slice(0, 10) });
  await browser.close();
  require('fs').writeFileSync(OUT + '/test-results.json', JSON.stringify(results, null, 1));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
