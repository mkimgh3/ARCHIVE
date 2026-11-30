// Today's screen, live (index.html). The talk opens on the room itself: the conference camera's picture, full
// screen and mirrored (a bit of self-reflection), which then pulls back into a TV on the wall, "Right now".
//
// Every frame, index.html asks LIVECAM.pull(seen, fit) for today's picture; this file decides which one it is:
//   live    the camera's newest frame, mirrored (drawn only while today's screen can be seen)
//   saved   a frame saved from the start of the talk: the camera's picture a few seconds after it comes on, then
//           again the moment the pull-back starts (the room as the talk begins). It is kept in the browser
//           (localStorage), so it is there from the first instant next time too. It shows while the camera starts
//           up, and whenever the camera fails: unplugged, busy in another app, blocked, or frozen.
//   photo   today.jpg (SCREENS.today.image), only while no frame has ever been saved and there is no camera
// It all happens by itself: a failure falls back to the saved frame, the camera is tried again every few seconds
// (and whenever a camera is plugged in), and once it works today's screen is live again.
// The camera is only on while today's screen can be seen: a moment after the talk leaves it, the camera is let go
// (its light goes off, other apps can use it), and it opens again as soon as today's screen comes back into view.
// Until its first new picture, today's screen keeps the last one it showed.
// Keys: C holds the saved frame instead of the live picture (C again: live). H shows the camera's state.
//
// In the room: serve this folder (python3 -m http.server 8765) and open http://localhost:8765/#full in Chrome.
// Allow the camera once at the rehearsal; Chrome remembers that for localhost (opened as a file, it may ask every
// time). Close Teams, Zoom and anything else using the camera first: on Windows a camera can be held by one app.
(() => {
'use strict';

const KEY_FRAME = 'screens.savedFrame', KEY_CAM = 'screens.cameraId';
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
};
const VIRTUAL = /virtual|obs|ndi|snap camera|xsplit|manycam|droidcam/i;
const MAXW = 1920;              // today's picture is at most this wide, whatever the camera gives
const SETTLE = 2500;            // ms of live picture before the first frame is saved (exposure and colour settle)
const STALL = 2500;             // ms without a new frame: the camera has frozen
const RETRY = 3000;             // ms between tries while the camera isn't working
const SLEEP_AFTER = 1500;       // ms with today's screen out of view before the camera is let go

const opt = { camera: 'logitech', mirror: true, photo: '' };
let want = [];                  // pieces of the camera's name to look for
let started = false, opening = false, retryTimer = 0;
let mode = 'none';              // what today's screen shows: live, saved, photo, none (the page's own stand-in)
let camState = 'off';           // off, asking, live, frozen, failed, asleep (let go while today's screen is out of view)
let reason = '', camLabel = '', camSize = '';
let hold = false;
let asleep = false, lastSeenAt = 0;

let video = null, stream = null, track = null;
let rvfcSeen = false, newFrame = false, lastFrameAt = 0, firstLiveAt = 0, lastFit = 0;

let out = document.createElement('canvas');              // today's picture, as handed to index.html
let octx = out.getContext('2d');
// a picture the browser won't let the page use (from another site without permission) spoils the canvas it is
// drawn into for good: start a clean one
function freshOut() { out = document.createElement('canvas'); octx = out.getContext('2d'); resized = true; }
// pictures from the page's own site, or from one that allows it, can be used; others can only be shown
const usable = (img) => {
  try { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 1, 1); x.getImageData(0, 0, 1, 1); return true; }
  catch (e) { return false; }
};
const CORS = /^https?:$/.test(location.protocol);   // ask other sites for permission (not for a page opened as a file)
const saved = document.createElement('canvas');          // the saved frame
let savedOk = false, savedNow = false, savedWhen = '';   // savedNow: saved during this visit
let photo = null;
let pending = false, resized = true, avgDue = 0;
const avgCv = document.createElement('canvas');
avgCv.width = 6; avgCv.height = 4;
const avgCtx = avgCv.getContext('2d', { willReadFrequently: true });

const now = () => performance.now();
const clock = () => new Date().toTimeString().slice(0, 5);

function avgOf(src) {
  avgCtx.drawImage(src, 0, 0, 6, 4);
  const d = avgCtx.getImageData(0, 0, 6, 4).data;
  const a = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) { a[0] += d[i]; a[1] += d[i + 1]; a[2] += d[i + 2]; }
  return a.map((v) => v / (255 * 24));
}

// draw a picture into today's, its size kept (at most MAXW wide)
function drawInto(src, w, h, mirror) {
  const k = Math.min(1, MAXW / w);
  const W = Math.round(w * k), H = Math.round(h * k);
  if (out.width !== W || out.height !== H) { out.width = W; out.height = H; resized = true; }
  octx.setTransform(mirror ? -1 : 1, 0, 0, 1, mirror ? W : 0, 0);
  octx.drawImage(src, 0, 0, W, H);
  octx.setTransform(1, 0, 0, 1, 0, 0);
  pending = true;
  avgDue = 0;
}

// what today's screen falls back to when the camera isn't live
function showFallback() {
  if (savedOk) { mode = 'saved'; drawInto(saved, saved.width, saved.height, false); }   // already mirrored
  else if (photo) { mode = 'photo'; drawInto(photo, photo.naturalWidth, photo.naturalHeight, false); }
  else if (mode === 'live') mode = 'frozen';   // nothing saved yet: the last live frame stays
}

// keep the current picture as the saved frame, here and in the browser for next time
function saveFrame(why) {
  if (!out.width) return;
  if (saved.width !== out.width || saved.height !== out.height) { saved.width = out.width; saved.height = out.height; }
  saved.getContext('2d').drawImage(out, 0, 0);
  savedOk = true; savedNow = true; savedWhen = `${clock()} (${why})`;
  const k = Math.min(1, 1280 / out.width);
  const t = document.createElement('canvas');
  t.width = Math.round(out.width * k); t.height = Math.round(out.height * k);
  t.getContext('2d').drawImage(out, 0, 0, t.width, t.height);
  let url = '';
  try { url = t.toDataURL('image/jpeg', 0.85); } catch (e) { /* nothing to keep */ }
  if (url && !store.set(KEY_FRAME, JSON.stringify({ url, when: new Date().toISOString() }))) console.warn('livecam: the saved frame could not be kept in the browser');
}

function loadSaved() {
  let rec = null;
  try { rec = JSON.parse(store.get(KEY_FRAME) || 'null'); } catch (e) { rec = null; }
  if (!rec || !rec.url) return;
  const img = new Image();
  img.onload = () => {
    if (savedNow || !img.naturalWidth) return;          // a fresher one was saved meanwhile
    saved.width = img.naturalWidth; saved.height = img.naturalHeight;
    saved.getContext('2d').drawImage(img, 0, 0);
    savedOk = true;
    const d = new Date(rec.when);
    savedWhen = Number.isNaN(+d) ? 'earlier' : `${d.toDateString().slice(4, 10)} ${d.toTimeString().slice(0, 5)} (earlier visit)`;
    if (mode !== 'live') showFallback();
  };
  img.src = rec.url;
}

function loadPhoto(src) {
  if (!src) return;
  const img = new Image();
  if (CORS) img.crossOrigin = 'anonymous';
  img.onload = () => {
    if (!img.naturalWidth) return;
    if (!usable(img)) { console.warn(`livecam: ${src} can't be used here (another site's picture)`); return; }
    photo = img;
    if (mode === 'none') showFallback();
  };
  img.src = src;
}

const wanted = (label) => want.some((w) => label.toLowerCase().includes(w));

// the camera to open: the one whose name matches (hit), else the last one used, else a front (selfie) camera, else
// the first real (not virtual) one; null leaves it to the browser
async function pickId() {
  let list = [];
  try { list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'); } catch (e) { list = []; }
  const named = list.filter((d) => d.label);   // names show only once the page is allowed the camera
  const hit = named.find((d) => wanted(d.label));
  if (hit) return { id: hit.deviceId, hit: true };
  const last = store.get(KEY_CAM);
  if (last && list.some((d) => d.deviceId === last)) return { id: last, hit: false };
  const real = named.find((d) => /front|user|facetime/i.test(d.label)) || named.find((d) => !VIRTUAL.test(d.label));
  return { id: real ? real.deviceId : null, hit: false };
}

const gum = (id) => navigator.mediaDevices.getUserMedia({
  audio: false,
  video: { ...(id ? { deviceId: { exact: id } } : { facingMode: { ideal: 'user' } }), width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
});
const stopStream = (s) => { if (s) s.getTracks().forEach((t) => { try { t.stop(); } catch (e) { /* gone already */ } }); };

async function open() {
  if (asleep || opening || camState === 'live' || camState === 'frozen') return;
  clearTimeout(retryTimer); retryTimer = 0;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return fail({ name: 'NoCameraAPI', message: 'this browser gives the page no camera (open it in Safari or Chrome, from https:// or http://localhost)' });
  }
  opening = true;
  camState = 'asking';
  let s = null;
  try {
    const { id } = await pickId();
    try { s = await gum(id); } catch (e) { if (!id) throw e; s = await gum(null); }   // the remembered one is gone: any
    // before the page was allowed the camera there were no names to choose by: now there are, so switch if the
    // one asked for is there and isn't the one that opened (with no such camera, the one that opened stays)
    const t0 = s.getVideoTracks()[0];
    if (want.length && t0 && !wanted(t0.label || '')) {
      const { id: id2, hit } = await pickId();
      if (hit && id2 !== (t0.getSettings().deviceId || '')) {
        try { const s2 = await gum(id2); stopStream(s); s = s2; } catch (e) { /* keep the one that works */ }
      }
    }
    if (asleep) { stopStream(s); camState = 'asleep'; return; }   // the talk moved on while it was opening
    attach(s);
  } catch (e) {
    stopStream(s);
    fail(e);
  } finally {
    opening = false;
  }
}

function attach(s) {
  stopStream(stream);
  stream = s;
  track = s.getVideoTracks()[0] || null;
  if (!track) return fail({ name: 'NoVideo', message: 'the camera gave no picture' });
  camLabel = track.label || 'camera';
  const st = track.getSettings();
  if (st.deviceId) store.set(KEY_CAM, st.deviceId);
  if (!video) {
    video = document.createElement('video');
    video.muted = true; video.playsInline = true; video.autoplay = true;
    video.setAttribute('aria-hidden', 'true');
    // in the page, on screen but behind everything and see-through, so the browser keeps playing it (Safari pauses
    // videos it thinks can't be seen)
    video.style.cssText = 'position:fixed;left:0;top:0;width:160px;height:90px;opacity:0.01;pointer-events:none;z-index:-1';
    document.body.appendChild(video);
  }
  video.srcObject = s;
  video.play().catch(() => {});
  rvfcSeen = false; newFrame = false; firstLiveAt = 0;
  lastFrameAt = now();
  camState = 'live';
  reason = '';
  if (typeof video.requestVideoFrameCallback === 'function') {
    const v = video, src = s;
    const onFrame = () => {
      if (stream !== src) return;                       // a newer stream took over
      rvfcSeen = true; newFrame = true; lastFrameAt = now();
      if (camState === 'frozen') { camState = 'live'; reason = ''; }   // frames again: back to live
      v.requestVideoFrameCallback(onFrame);
    };
    v.requestVideoFrameCallback(onFrame);
  }
  track.addEventListener('ended', () => { if (track && stream === s) lost({ name: 'Ended', message: 'the camera was disconnected' }); });
  track.addEventListener('mute', () => { if (stream === s && camState === 'live') { camState = 'frozen'; reason = 'the camera stopped sending pictures'; if (mode === 'live') showFallback(); } });
  track.addEventListener('unmute', () => { if (stream === s && camState === 'frozen') { camState = 'live'; reason = ''; lastFrameAt = now(); } });
  console.info(`livecam: live from ${camLabel}${st.width ? ` at ${st.width}×${st.height}` : ''}`);
}

// the camera went away after working: back to the saved frame, and try again
function lost(e) {
  stopStream(stream); stream = null; track = null;
  fail(e);
}

function fail(e) {
  if (asleep) { camState = 'asleep'; return; }          // let go on purpose meanwhile: nothing to retry
  camState = 'failed';
  const was = reason;
  reason = `${e && e.name ? e.name : 'Error'}: ${e && e.message ? e.message : e}`;
  if (reason !== was) console.warn('livecam:', reason, savedOk ? '(showing the saved frame)' : photo ? '(showing the photo)' : '');
  if (mode === 'live' || mode === 'none') showFallback();
  // blocked by the browser: asking again would only nag (and Chrome blocks a page that asks too often)
  const blocked = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError' || e.name === 'NoCameraAPI');
  if (!blocked && !retryTimer) retryTimer = setTimeout(() => { retryTimer = 0; open(); }, RETRY);
}

// let the camera go: today's screen keeps the last picture it showed (mode stays as it was)
function sleep() {
  if (asleep) return;
  asleep = true;
  clearTimeout(retryTimer); retryTimer = 0;
  stopStream(stream); stream = null; track = null;
  if (video) video.srcObject = null;
  camState = 'asleep'; reason = '';
  console.info('livecam: camera off (today\'s screen is out of view)');
}
// today's screen is back in view: open the camera again
function wake() {
  if (!asleep) return;
  asleep = false;
  camState = 'off';
  console.info('livecam: camera on again (today\'s screen is back)');
  open();
}
// checked on a timer, not only when index.html asks for a picture: the plinko part, for one, never asks
setInterval(() => { if (started && !asleep && now() - lastSeenAt > SLEEP_AFTER) sleep(); }, 500);

// a hidden tab gets no frames: don't take that for a frozen camera
document.addEventListener('visibilitychange', () => { lastFrameAt = now(); });
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
  navigator.mediaDevices.addEventListener('devicechange', () => { if (started && camState === 'failed') open(); });
}

function toggleHold() {
  hold = !hold;
  if (hold) { if (mode === 'live') showFallback(); }
  else newFrame = true;                                 // live again with the next frame
  console.info(`livecam: ${hold ? 'holding the saved frame' : 'live'}`);
}
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  if ((e.key === 'c' || e.key === 'C') && started) toggleHold();
});

// ?camstatus in the address: the camera's state in small type at the top, for testing where there's no H key
if (/[?&]camstatus\b/.test(location.search)) {
  const tag = document.createElement('div');
  tag.style.cssText = 'position:fixed;left:8px;top:calc(8px + env(safe-area-inset-top,0px));z-index:40;pointer-events:none;'
    + 'font:11px/1.35 ui-monospace,Menlo,monospace;color:#f2e6d0;background:rgba(0,0,0,0.6);padding:6px 8px;border-radius:6px;white-space:pre-wrap;max-width:calc(100vw - 32px)';
  const errs = [];
  addEventListener('error', (e) => { errs.push(`error: ${e.message} (${String(e.filename || '').split('/').pop()}:${e.lineno})`); });
  addEventListener('unhandledrejection', (e) => { errs.push(`error: ${e.reason && e.reason.message ? e.reason.message : e.reason}`); });
  const origErr = console.error;
  console.error = (...a) => { errs.push(`error: ${a.map(String).join(' ')}`.slice(0, 300)); origErr.apply(console, a); };
  const add = () => {
    document.body.appendChild(tag);
    setInterval(() => {
      const gl = document.body.classList.contains('nogl') ? '\nWebGL: FAILED (the wall cannot be drawn)' : '';
      tag.textContent = window.LIVECAM.status() + gl + (errs.length ? '\n' + errs.slice(-4).join('\n') : '');
    }, 500);
  };
  if (document.body) add(); else addEventListener('DOMContentLoaded', add);
}

window.LIVECAM = {
  // opts: { camera: 'logitech' | ['name', 'pieces'] | true (any) | false (none), mirror, photo: today's photo }
  init(o = {}) {
    Object.assign(opt, o);
    const c = opt.camera;
    if (c === false) want = [];
    else if (Array.isArray(c)) want = c.map((s) => String(s).toLowerCase()).filter(Boolean);
    else if (c === true || c == null || c === '') want = [];
    else if (String(c).toLowerCase() === 'logitech') want = ['logitech', 'logi ', '046d:'];   // 046d: Logitech's USB maker id, in Chrome's camera names
    else want = [String(c).toLowerCase()];
    loadSaved();
    loadPhoto(opt.photo);
  },
  // start the camera (pull does this by itself the first time today's screen can be seen)
  start() {
    if (started || opt.camera === false) return;
    started = true;
    open();
  },
  // index.html, every frame: seen (today's screen is on the view, big enough to matter) and fit (0 full screen →
  // 1 its place on the wall). Returns today's picture when it has changed, else null.
  pull(seen, fit) {
    const t = now();
    if (seen) { lastSeenAt = t; if (!started) this.start(); else if (asleep) wake(); }
    // the talk starts: the first move off the full-screen picture saves the frame just before it
    if (mode === 'live' && fit > 0.002 && lastFit <= 0.002) saveFrame('start of the talk');
    lastFit = fit;
    if (camState === 'live' && rvfcSeen && t - lastFrameAt > STALL) {
      camState = 'frozen'; reason = 'no new pictures from the camera';
      if (mode === 'live') showFallback();
    }
    // still frozen a while later, or its track ended without a word: open the camera again from scratch
    if (camState === 'frozen' && ((track && track.readyState === 'ended') || t - lastFrameAt > 4 * STALL)) {
      lost({ name: 'Frozen', message: 'the camera stopped; trying it again' });
    }
    const ready = camState === 'live' && video && video.readyState >= 2 && video.videoWidth > 0;
    if (ready && !hold && seen && (newFrame || !rvfcSeen)) {
      newFrame = false;
      if (!firstLiveAt) firstLiveAt = t;
      mode = 'live';
      camSize = `${video.videoWidth}×${video.videoHeight}`;
      drawInto(video, video.videoWidth, video.videoHeight, opt.mirror !== false);
      if (!savedNow && t - firstLiveAt > SETTLE) saveFrame('camera on');
    }
    if (!pending) return null;
    pending = false;
    const r = { canvas: out, aspect: out.width / out.height, resized, avg: null };
    resized = false;
    if (t >= avgDue) { avgDue = t + 400; try { r.avg = avgOf(out); } catch (e) { /* its glow stays as it was */ } }
    return r;
  },
  // index.html couldn't use today's picture (the browser refused it): drop what it showed and carry on without it
  fault(err) {
    const was = mode;
    freshOut();
    if (was === 'photo') photo = null;
    else if (was === 'saved') savedOk = false;
    else if (was === 'live' && stream) { lost({ name: err && err.name || 'Error', message: `the browser refused the camera's picture (${err && err.message})` }); return; }
    mode = 'none';
    showFallback();
    console.warn('livecam: today\'s picture was refused, falling back:', err && err.message);
  },
  status() {
    const cam = camState === 'live' ? `live: ${camLabel} ${camSize}` : camState === 'off' ? 'off (starts when today’s screen shows)'
      : camState === 'asleep' ? 'off: today’s screen is out of view (on again when it comes back)'
      : camState === 'asking' ? (reason ? `trying again (last time: ${reason})` : 'starting (allow the camera if Chrome asks)')
      : `${camState}: ${reason}`;
    return `camera ${cam}\ntoday shows ${hold ? 'the saved frame (C: live)' : mode}${savedOk ? ` · saved frame ${savedWhen}` : ' · no frame saved yet'}`;
  },
  state: () => ({ mode, camState, reason, camLabel, camSize, hold, savedOk, savedWhen, rvfcSeen }),
  saveNow: () => saveFrame('by hand'),
  toggleHold,
};
})();
