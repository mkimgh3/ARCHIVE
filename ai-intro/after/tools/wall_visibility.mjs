// Plays the whole talk in a headless Chrome, as the presenter would (→, wait for the move and any self-playing beat
// to finish, rest, → again), and logs the camera on every frame. tools/wall_visibility.py turns the log into which
// screens are seen, how big, how fast and for how long.
//
//   node tools/wall_visibility.mjs --url "http://127.0.0.1:4870/#full" --size 1920x1080 --out media/clips/visibility/run.json
//
// --fps n    frames logged per second of the talk (default 30)
// --rest s   seconds logged at each stop (default 1; the analysis treats a stop as held for as long as you talk)
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), all[i + 1]]] : a), []));
const url = args.url || 'http://127.0.0.1:4870/#full';
const fps = Number(args.fps || 30), rest = Number(args.rest || 1);
const [W, H] = (args.size || '1920x1080').split('x').map(Number);
const out = resolve(args.out || 'run.json');
const chrome = args.chrome || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9333 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), 'wallvis-'));
const proc = spawn(chrome, [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--headless=new',
  `--window-size=${W},${H}`, '--hide-scrollbars', '--mute-audio', '--no-first-run', '--use-angle=d3d11', '--enable-gpu',
  '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws, id = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => {
  const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params }));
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
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `{ const raf = window.requestAnimationFrame.bind(window); let n = 0;
    window.requestAnimationFrame = (cb) => (n++ < 2 ? raf(cb) : 0); }` });
  await send('Page.navigate', { url });
  for (let i = 0; i < 100; i++) { await sleep(100); if (await evaluate('!!window.__opening').catch(() => false)) break; }
  for (let i = 0; i < 20; i++) { await evaluate('__opening.step(0.1)'); await sleep(50); }
  const layout = await evaluate('__opening.layout()');

  // one frame: step the clock, then read the camera
  const STATE = `(() => { const s = __opening.state(); const B = __opening.beats;
    const auto = Object.values(B).some((b) => b.mode === 'auto' && !b.plinko && b.t > 0 && b.t < b.sec);
    const beat = (Object.values(B).filter((b) => scrollY >= b.start - 4).pop() || {}).id;
    return [s.cam.x, s.cam.y, s.cam.span, s.exposures, s.dim, s.VW, s.VHp, __opening.moving() ? 1 : 0, auto ? 1 : 0, beat, __opening.plinko() ? 1 : 0]; })()`;
  const frames = [];
  let t = 0, presses = 0;
  const frame = async (resting) => {
    const s = await evaluate(`__opening.step(${1 / fps}), ${STATE}`);
    t += 1 / fps;
    frames.push([+t.toFixed(4), s[0], s[1], s[2], s[3], s[4], resting ? 1 : 0, s[9]]);
    return s;
  };
  const press = () => evaluate(`dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })), 1`);
  // the opening view (today's photo, full screen) is a stop too
  for (let i = 0; i < rest * fps; i++) await frame(true);
  for (;;) {
    await press(); presses++;
    let s, still = 0, n = 0;
    do { s = await frame(false); n++; still = s[7] || s[8] ? 0 : still + 1; } while (still < 3 && n < fps * 120 && !s[10]);
    if (s[10]) { console.log(`plinko reached after ${presses} presses`); break; }
    for (let i = 0; i < rest * fps; i++) await frame(true);
    process.stdout.write(` ${s[9]}`);
    if (presses > 40) break;
  }
  console.log(`\n${frames.length} frames, ${t.toFixed(1)} s of talk`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ size: [W, H], fps, layout, frames }));
  console.log(`saved ${out}`);
} finally {
  try { ws && ws.close(); } catch { /* */ }
  proc.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* */ }
}
