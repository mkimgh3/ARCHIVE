// Screenshots of a scene at stepped times. Needs the dev server: (cd ai-intro/after && python3 -m http.server 8765)
// usage: node shots.cjs [scene] [times comma] [sizes: phone,laptop] [prefix]
const { chromium } = require('playwright');
const OUT = process.env.OUT || require('path').join(require('os').tmpdir(), 'plinko-shots'); require('fs').mkdirSync(OUT, { recursive: true });
const scene = process.argv[2] || 's0';
const times = (process.argv[3] || '0.5,2,4,7,10,14,20,26').split(',').map(Number);
const sizes = (process.argv[4] || 'phone,laptop').split(',');
const prefix = process.argv[5] || '';
const VP = { phone: { width: 390, height: 844 }, laptop: { width: 1440, height: 900 } };
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const sz of sizes) {
    const page = await browser.newPage({ viewport: VP[sz], deviceScaleFactor: 1 });
    const errs = [];
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
    page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
    page.on('requestfailed', (r) => errs.push('requestfailed: ' + r.url() + ' ' + (r.failure() && r.failure().errorText)));
    await page.goto(`http://localhost:8765/dev.html?s=${scene}&hud=0&pause=1`);
    await page.waitForFunction(() => window.AFdev && window.AFdev.ready, null, { timeout: 20000 });
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate((s) => { AFdev.pause(); AFdev.go(s, 0); }, scene);
    let t = 0;
    for (const T of times) {
      const n = Math.round((T - t) * 60);
      if (n > 0) await page.evaluate((n) => { const k = Math.min(12, n); if (n - k > 0) AFdev.step(n - k, 1 / 60); for (let i = 0; i < k; i++) AFdev.step(1, 1 / 60); }, n);
      t = T;
      const st = await page.evaluate(() => AFdev.state());
      const f = `${OUT}/${prefix}${scene}-${sz}-t${String(T).replace('.', '_')}.png`;
      await page.screenshot({ path: f });
      console.log(sz, 'T', T, 'gl', st.gl, 'balls', st.balls, 'tokens', st.tokens, 'stepMs', st.stepMs, 'drawMs', st.drawMs, '→', f.split('/').pop());
    }
    if (errs.length) console.log('CONSOLE:', errs.slice(0, 12).join('\n'));
    await page.close();
  }
  await browser.close();
})();
