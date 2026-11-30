// Records the wall as a video, frame by frame, in a headless Chrome: the page's clock is stepped by hand
// (__opening.step), so the film plays at true speed however slowly the frames are taken.
//
//   node tools/record_wall.mjs --url "http://127.0.0.1:4870/?clips#out" --keys 2 --sec 10 --out media/clips/test/wall.mp4
//
// --keys n   presses → n times, one after another as each move ends (a beat's move, like the talk)
// --lead s   seconds recorded before the first key
// --wait s   seconds of the page running before the recording starts (photos and clips loading)
// --size WxH the view (default 1280x720)
// --eval js  instead of recording: evaluate js once the page has loaded and print the result as JSON (to --out if given)
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), all[i + 1]]] : a), []));
const url = args.url || 'http://127.0.0.1:4870/?clips#out';
const sec = Number(args.sec || 10), fps = Number(args.fps || 30), keys = Number(args.keys || 0), wait = Number(args.wait || 4);
const [W, H] = (args.size || '1280x720').split('x').map(Number);
const out = resolve(args.out || 'wall.mp4');
const chrome = args.chrome || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9333 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), 'wallrec-'));
const frames = mkdtempSync(join(tmpdir(), 'wallrec-frames-'));

const proc = spawn(chrome, [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--headless=new',
  `--window-size=${W},${H}`, '--hide-scrollbars', '--mute-audio', '--no-first-run', '--use-angle=d3d11', '--enable-gpu',
  '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws, id = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => {
  const i = ++id;
  pending.set(i, { res, rej });
  ws.send(JSON.stringify({ id: i, method, params }));
});
const evaluate = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};

try {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    await sleep(200);
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page'); } catch { /* not up yet */ }
  }
  if (!target) throw new Error('Chrome did not start');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
    if (m.method === 'Runtime.consoleAPICalled') console.log('  page:', m.params.args.map((a) => a.value ?? a.description).join(' '));
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  // the page's own frame loop stays off: frames are made only by __opening.step, below
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `{ const raf = window.requestAnimationFrame.bind(window); let n = 0;
    window.requestAnimationFrame = (cb) => (n++ < 2 ? raf(cb) : 0); }` });
  await send('Page.navigate', { url });
  for (let i = 0; i < 100; i++) { await sleep(100); if (await evaluate('!!window.__opening').catch(() => false)) break; }
  // let the photos and clips load, running the clock meanwhile
  for (let i = 0; i < wait * 10; i++) { await evaluate('__opening.step(0.1)'); await sleep(100); }
  const info = await evaluate(`({ gl: (() => { const c = document.querySelector('canvas'); const g = c && c.getContext('webgl2'); const d = g && g.getExtension('WEBGL_debug_renderer_info'); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : '?'; })(), clips: window.CLIPTEST ? window.CLIPTEST.targets.length : 0 })`);
  console.log(`renderer: ${info.gl}; clip screens: ${info.clips}`);
  if (args.eval) {
    const v = JSON.stringify(await evaluate(args.eval));
    if (args.out) { writeFileSync(out, v); console.log(`saved ${out}`); } else console.log(v);
  } else {

  let pressed = 0;
  const press = () => evaluate(`dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })), 1`);
  const n = Math.round(sec * fps), lead = Math.round(Number(args.lead || 0) * fps);
  for (let f = 0; f < n; f++) {
    if (f === lead && keys > 0) { await press(); pressed++; }
    await evaluate(`__opening.step(${1 / fps})`);
    const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    writeFileSync(join(frames, `${String(f).padStart(5, '0')}.jpg`), Buffer.from(shot.data, 'base64'));
    // the next key once the current move has ended
    if (pressed > 0 && pressed < keys && !(await evaluate('__opening.moving()'))) { await press(); pressed++; }
    if (f % fps === 0) process.stdout.write(`  ${f / fps}s`);
  }
  console.log();
  mkdirSync(resolve(out, '..'), { recursive: true });
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(fps), '-i', join(frames, '%05d.jpg'), '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p', '-crf', '18', out], { stdio: 'inherit' });
  console.log(`saved ${out}`);
  }
} finally {
  try { ws && ws.close(); } catch { /* */ }
  proc.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); rmSync(frames, { recursive: true, force: true }); } catch { /* */ }
}
