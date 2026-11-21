#!/usr/bin/env node
/*
 * Capture round: renders every fixed view of the archive at desktop and phone
 * size, writes a contact sheet, and (with --compare) a before/after/diff sheet.
 *
 *   npm run capture                       # new round, auto-named
 *   npm run capture -- --compare prev     # also diff against the previous round
 *   npm run capture -- --round baseline   # name the round
 *   npm run capture -- --only specimen    # only views whose name contains "specimen"
 *   npm run capture -- --url http://localhost:3000   # use a running server, skip build
 *   npm run capture -- --offline          # stub remote images (no network / deterministic)
 *
 * Output: captures/<round>/{*.png, manifest.json, sheet.html, sheet.png,
 *         compare.json, compare.html, compare.png}
 */
const { chromium } = require('playwright');
const { spawn, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const net = require('net');

const ROOT = path.resolve(__dirname, '..');
const CAPTURES = path.join(ROOT, 'captures');
const PORT = 4317;

// ---------- args ----------
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const opt = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};

const commit = (() => {
  try {
    const sha = execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim();
    const dirty = execSync('git status --porcelain -- src index.html', { cwd: ROOT }).toString().trim();
    return dirty ? `${sha}+dirty` : sha;
  } catch {
    return 'nogit';
  }
})();
const stamp = new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '');
const roundName = opt('round') || `${stamp}_${commit.replace('+', '-')}`;
const roundDir = path.join(CAPTURES, roundName);
const only = opt('only');
const offline = flag('offline');

// ---------- viewports ----------
const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
};

// ---------- fixed views ----------
// Each view starts from a fresh page load. Keep names stable: they are the
// keys that before/after comparisons match on.
const clickText = (page, text) => page.getByText(text, { exact: true }).first().click();
const openCenterCard = async (page) => {
  const vp = page.viewportSize();
  await page.mouse.click(vp.width / 2, vp.height / 2);
  await page.getByText('CLOSE', { exact: true }).first().waitFor();
};
const openTab = async (page, label) => {
  await openCenterCard(page);
  await clickText(page, label);
};

const VIEWS = [
  { name: 'home', run: async () => {} },
  {
    name: 'home-next',
    run: async (page) => {
      await page.evaluate(() => {
        const main = document.querySelector('main');
        const h = main.querySelector('section').getBoundingClientRect().height;
        main.scrollBy({ top: h, behavior: 'instant' });
      });
    },
  },
  { name: 'grid', run: (page) => page.locator('button[title="Toggle Index Grid"]').click() },
  { name: 'specimen', run: openCenterCard },
  { name: 'specimen-firing', run: (page) => openTab(page, 'FIRING & CLAY') },
  { name: 'specimen-glaze', run: (page) => openTab(page, 'SURFACE & GLAZE') },
  {
    name: 'material-lab',
    run: async (page) => {
      await openCenterCard(page);
      const btn = page.getByText('EXPLORE IN MATERIAL LAB');
      for (const tab of ['STATEMENT', 'FIRING & CLAY', 'SURFACE & GLAZE']) {
        if (await btn.isVisible()) break;
        await clickText(page, tab);
      }
      await btn.click();
    },
  },
  { name: 'bio', run: (page) => page.locator('button[title="Artist Bio & Monograph"]').click() },
];

// ---------- helpers ----------
const placeholderSvg = (label) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1600"><rect width="100%" height="100%" fill="#c8c8c8"/>` +
  `<text x="50%" y="50%" text-anchor="middle" font-family="monospace" font-size="48" fill="#777">${label}</text></svg>`;

const waitPort = (port, ms = 20000) =>
  new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tryOnce = () => {
      const s = net.connect(port, '127.0.0.1');
      s.on('connect', () => (s.end(), resolve()));
      s.on('error', () => (Date.now() - t0 > ms ? reject(new Error(`port ${port} never opened`)) : setTimeout(tryOnce, 200)));
    };
    tryOnce();
  });

const toDataUri = (file) => `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;

const resolvePrev = () => {
  if (!fs.existsSync(CAPTURES)) return null;
  const rounds = fs
    .readdirSync(CAPTURES)
    .filter((d) => d !== roundName && fs.existsSync(path.join(CAPTURES, d, 'manifest.json')))
    .map((d) => ({ d, t: JSON.parse(fs.readFileSync(path.join(CAPTURES, d, 'manifest.json'))).time }))
    .sort((a, b) => (a.t < b.t ? 1 : -1));
  return rounds[0]?.d || null;
};

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const SHEET_CSS = `
  body{margin:0;padding:32px;background:#f4f4f5;color:#18181b;font:12px/1.4 ui-monospace,Menlo,monospace;width:1136px}
  h1{font-size:16px;letter-spacing:.15em;text-transform:uppercase;margin:0 0 4px}
  .meta{color:#71717a;margin-bottom:24px}
  h2{font-size:12px;letter-spacing:.2em;text-transform:uppercase;margin:28px 0 10px;color:#52525b}
  .grid{display:grid;gap:14px}
  .desktop{grid-template-columns:repeat(2,1fr)} .phone{grid-template-columns:repeat(4,1fr)}
  figure{margin:0;background:#fff;border:1px solid #e4e4e7;padding:6px}
  img{width:100%;display:block}
  figcaption{padding-top:6px;color:#3f3f46} .warn{color:#b45309}
  table{border-collapse:collapse;width:100%} td{vertical-align:top;padding:6px;border-bottom:1px solid #e4e4e7}
  td.l{width:150px} .pct{font-size:14px;font-weight:bold}`;

// ---------- capture ----------
async function main() {
  fs.mkdirSync(roundDir, { recursive: true });

  let server;
  let baseUrl = opt('url');
  if (!baseUrl) {
    if (!flag('no-build')) execSync('npm run build', { cwd: ROOT, stdio: 'ignore' });
    server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
    await waitPort(PORT);
    baseUrl = `http://127.0.0.1:${PORT}/`;
  }

  const browser = await chromium.launch();
  const shots = [];
  try {
    for (const [vpName, vpOpts] of Object.entries(VIEWPORTS)) {
      const ctx = await browser.newContext({ ...vpOpts, reducedMotion: 'reduce' });
      if (offline) {
        await ctx.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (route) =>
          route.request().resourceType() === 'image'
            ? route.fulfill({ contentType: 'image/svg+xml', body: placeholderSvg('REMOTE IMAGE (offline)') })
            : route.abort(),
        );
      }
      for (const view of VIEWS) {
        if (only && !view.name.includes(only)) continue;
        const id = `${view.name}--${vpName}`;
        const page = await ctx.newPage();
        const consoleErrors = [];
        const failedRequests = [];
        page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
        page.on('pageerror', (e) => consoleErrors.push(String(e)));
        page.on('requestfailed', (r) => failedRequests.push(r.url().slice(0, 120)));
        let error = null;
        try {
          await page.goto(baseUrl, { waitUntil: 'load' });
          await page.getByText('LOADING ARCHIVE // MARK KIM').waitFor({ state: 'detached', timeout: 5000 });
          await view.run(page);
          await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
          await page.waitForTimeout(700); // let motion/snap settle
        } catch (e) {
          error = e.message.split('\n')[0];
        }
        const file = `${id}.png`;
        await page.screenshot({ path: path.join(roundDir, file), animations: 'disabled' });
        const vp = vpOpts.viewport;
        shots.push({
          id,
          view: view.name,
          viewport: vpName,
          size: `${vp.width}x${vp.height}`,
          file,
          // "location line": everything needed to reproduce this exact frame
          location: `${view.name} · ${vpName} ${vp.width}×${vp.height} · ${commit}`,
          error,
          consoleErrors,
          failedRequests,
        });
        console.log(`${error ? '✗' : '✓'} ${id}${error ? `  (${error})` : ''}${failedRequests.length ? `  [${failedRequests.length} failed req]` : ''}`);
        await page.close();
      }
      await ctx.close();
    }

    const manifest = { round: roundName, commit, time: new Date().toISOString(), baseUrl, offline, shots };
    fs.writeFileSync(path.join(roundDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    await writeSheet(browser, manifest);

    const cmp = opt('compare');
    if (cmp) {
      const against = cmp === 'prev' ? resolvePrev() : cmp;
      if (!against) console.log('no previous round to compare against');
      else await writeCompare(browser, manifest, against);
    }
  } finally {
    await browser.close();
    if (server) server.kill();
  }
  console.log(`\nround: ${path.relative(ROOT, roundDir)}`);
}

async function renderHtml(browser, htmlFile, pngFile) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2 });
  await page.goto(`file://${htmlFile}`);
  await page.screenshot({ path: pngFile, fullPage: true });
  await page.close();
}

async function writeSheet(browser, m) {
  const tile = (s) =>
    `<figure><img src="${s.file}"><figcaption>${esc(s.location)}` +
    (s.error ? `<br><span class="warn">✗ ${esc(s.error)}</span>` : '') +
    (s.consoleErrors.length ? `<br><span class="warn">${s.consoleErrors.length} console error(s)</span>` : '') +
    (s.failedRequests.length ? `<br><span class="warn">${s.failedRequests.length} failed request(s)</span>` : '') +
    `</figcaption></figure>`;
  const section = (vp) => {
    const list = m.shots.filter((s) => s.viewport === vp);
    return list.length ? `<h2>${vp}</h2><div class="grid ${vp}">${list.map(tile).join('')}</div>` : '';
  };
  const html = `<!doctype html><meta charset="utf-8"><style>${SHEET_CSS}</style>
    <h1>Mark Kim Ceramic Archive — capture round</h1>
    <div class="meta">${esc(m.round)} · commit ${esc(m.commit)} · ${esc(m.time)}${m.offline ? ' · remote images stubbed' : ''}</div>
    ${section('desktop')}${section('phone')}`;
  const file = path.join(roundDir, 'sheet.html');
  fs.writeFileSync(file, html);
  await renderHtml(browser, file, path.join(roundDir, 'sheet.png'));
}

async function writeCompare(browser, m, againstName) {
  const beforeDir = path.join(CAPTURES, againstName);
  if (!fs.existsSync(beforeDir)) throw new Error(`no such round: ${againstName}`);
  const diffPage = await browser.newPage();
  const rows = [];
  for (const s of m.shots) {
    const before = path.join(beforeDir, s.file);
    if (!fs.existsSync(before)) {
      rows.push({ id: s.id, location: s.location, status: 'new' });
      continue;
    }
    // Pixel diff in a canvas: changed pixels in magenta over a faded copy of "after".
    const r = await diffPage.evaluate(
      async ({ a, b }) => {
        const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
        const [ia, ib] = await Promise.all([load(a), load(b)]);
        const w = Math.max(ia.width, ib.width), h = Math.max(ia.height, ib.height);
        const px = (img) => { const c = new OffscreenCanvas(w, h); const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, w, h).data; };
        const A = px(ia), B = px(ib);
        const out = new OffscreenCanvas(w, h), ox = out.getContext('2d'), od = ox.createImageData(w, h);
        let changed = 0;
        for (let i = 0; i < A.length; i += 4) {
          const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2]));
          if (d > 16) { changed++; od.data[i] = 236; od.data[i + 1] = 0; od.data[i + 2] = 140; }
          else { const g = 225 + ((B[i] + B[i + 1] + B[i + 2]) / 3) * 0.12; od.data[i] = od.data[i + 1] = od.data[i + 2] = g; }
          od.data[i + 3] = 255;
        }
        ox.putImageData(od, 0, 0);
        const blob = await out.convertToBlob({ type: 'image/png' });
        const buf = new Uint8Array(await blob.arrayBuffer());
        let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        return { pct: (100 * changed) / (w * h), sizeChanged: ia.width !== ib.width || ia.height !== ib.height, png: btoa(bin) };
      },
      { a: toDataUri(before), b: toDataUri(path.join(roundDir, s.file)) },
    );
    const diffFile = `diff--${s.id}.png`;
    fs.writeFileSync(path.join(roundDir, diffFile), Buffer.from(r.png, 'base64'));
    rows.push({ id: s.id, location: s.location, status: r.pct > 0.05 ? 'changed' : 'same', pct: +r.pct.toFixed(3), sizeChanged: r.sizeChanged, before: path.relative(roundDir, before), after: s.file, diff: diffFile });
  }
  await diffPage.close();
  rows.sort((x, y) => (y.pct ?? 101) - (x.pct ?? 101));
  fs.writeFileSync(path.join(roundDir, 'compare.json'), JSON.stringify({ before: againstName, after: m.round, rows }, null, 2));

  const changed = rows.filter((r) => r.status !== 'same');
  const html = `<!doctype html><meta charset="utf-8"><style>${SHEET_CSS}</style>
    <h1>Before / after / diff</h1>
    <div class="meta">${esc(againstName)} → ${esc(m.round)} · ${changed.length} of ${rows.length} views changed · magenta = changed pixels</div>
    <table>${changed
      .map((r) =>
        r.status === 'new'
          ? `<tr><td class="l">${esc(r.id)}<br>NEW VIEW</td><td colspan=3><img src="${r.id}.png" style="max-width:360px"></td></tr>`
          : `<tr><td class="l">${esc(r.location)}<br><span class="pct">${r.pct}%</span></td><td><img src="${r.before}"></td><td><img src="${r.after}"></td><td><img src="${r.diff}"></td></tr>`,
      )
      .join('')}</table>
    ${changed.length ? '' : '<p>No visible change in any view.</p>'}`;
  const file = path.join(roundDir, 'compare.html');
  fs.writeFileSync(file, html);
  await renderHtml(browser, file, path.join(roundDir, 'compare.png'));
  console.log(`compare vs ${againstName}: ${changed.length}/${rows.length} views changed`);
  for (const r of changed) console.log(`  ${r.status === 'new' ? 'NEW ' : `${String(r.pct).padStart(7)}%`}  ${r.id}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
