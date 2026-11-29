// The ChatGPT screen from the opening (Screens Opening, 30 November 2022), as its last frame looks once the camera
// has dived into it and the tube has gone flat. A faithful copy of drawGpt() and its timings from the opening, so the
// plinko layer can draw the exact same picture under the same pixels and take over without a seam.
//
// AF.chat.draw(ctx, gt)   draws the screen at time gt (seconds into the opening's 'gpt' beat) into a ctx whose
//                         transform maps 0..LW × 0..LH (call with identity transform on an LW×LH canvas, or scale)
// AF.chat.SEC             the beat's length: draw(ctx, SEC) is the frame the opening ends on
// AF.chat.layout()        where the final frame's pieces are, in canvas px (LW×LH): greeting, the visitor's question
//                         bubble with each word's box, the reply's lines with each word's box
// AF.chat.rectFor(W, H)   where that picture sits on screen (CSS px) at the end of the dive: as wide as the view,
//                         4:3, centred (the opening's spanInside framing)
(() => {
'use strict';
const AF = (window.AF = window.AF || {});
const CFG = window.SCREENS || {};

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function wrapWords(c, text, maxW) {
  const out = [];
  let line = '';
  for (const w of text.split(' ')) {
    const t = line ? `${line} ${w}` : w;
    if (line && c.measureText(t).width > maxW) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}
function roundRect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

const LW = 1024, LH = 768;
const GPT_GREET = String(CFG.chatGreeting || 'Hey there, how’s it going?');
const GPT_ASK = String(CFG.chatAsk || 'Hey Chat, how does AI work?');
const GPT_REPLY = String(CFG.chatReply || 'Let me generate some diagrams to help you understand.');
const GPT_FONT = '"Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif';
const GPT_T = (() => {
  const r = rng(2022);
  const stream = (text, t0) => {
    const chunks = text.match(/\s*[A-Za-z0-9]+|[’'][A-Za-z]+|\s*[^A-Za-z0-9\s]/g) || [text];
    let t = t0, s = '';
    const out = chunks.map((ch) => { s += ch; const at = t; t += 0.07 + r() * 0.11 + (/[,.?!]/.test(ch) ? 0.14 : 0); return [at, s]; });
    return [out, t];
  };
  const [greet, greetEnd] = stream(GPT_GREET, 1.7);
  let tc = greetEnd + 2.0;
  const ask = [];
  for (let k = 0; k < GPT_ASK.length; k++) { ask.push(tc); tc += (0.55 + r() * 0.8) / 14 + (GPT_ASK[k] === ' ' ? 0.04 : 0); }
  const sendAt = tc + 0.6, waitAt = sendAt + 0.6;
  const [reply, replyEnd] = stream(GPT_REPLY, waitAt + 1.0);
  return { on: 0.5, greet, greetEnd, ask, sendAt, waitAt, reply, replyEnd };
})();
const GPT_SEC = GPT_T.replyEnd + 2.0;

// opts.cursor === false hides the blinking cursors (useful once the plinko layer owns the picture)
function drawGpt(c, gt, opts = {}) {
  c.save();
  c.globalAlpha = 1;
  c.fillStyle = '#000'; c.fillRect(0, 0, LW, LH);
  if (gt <= 0) { c.restore(); return; }
  c.globalAlpha = smooth(clamp(gt / GPT_T.on));
  c.fillStyle = '#141518'; c.fillRect(0, 0, LW, LH);
  const L = 156, R = LW - 156;
  const blinkOn = (t0) => opts.cursor !== false && Math.floor((gt - t0) / 0.53) % 2 === 0;
  const lift = smooth(clamp((gt - GPT_T.sendAt) / 0.45)), sent = gt >= GPT_T.sendAt;
  c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  let shown = '';
  for (const [t, s] of GPT_T.greet) if (gt >= t) shown = s;
  const gy = lerp(318, 238, lift);
  c.font = `42px ${GPT_FONT}`; c.fillStyle = '#eeeeec';
  c.fillText(shown, L, gy);
  const streaming = gt >= GPT_T.greet[0][0] && gt < GPT_T.greetEnd;
  if (!sent && (streaming || blinkOn(0.6))) {
    const w = shown ? c.measureText(shown).width + 8 : 0;
    c.fillRect(L + w, gy + 6, 24, 3.5);
  }
  const n = GPT_T.ask.filter((t) => gt >= t).length;
  const by = 596, bh = 70, boxA = smooth(clamp((gt - (GPT_T.ask[0] - 0.7)) / 0.4));
  c.globalAlpha = boxA;
  c.fillStyle = '#25272c'; roundRect(c, L - 20, by, R - L + 40, bh, 35); c.fill();
  c.font = `27px ${GPT_FONT}`;
  if (!sent && n > 0) {
    const txt = GPT_ASK.slice(0, n);
    c.fillStyle = '#ececec'; c.fillText(txt, L + 14, by + 45);
    if (n < GPT_ASK.length || blinkOn(GPT_T.ask[GPT_T.ask.length - 1])) c.fillRect(L + 16 + c.measureText(txt).width, by + 18, 2.5, 34);
  } else {
    c.fillStyle = '#6f737b'; c.fillText('Message', L + 14, by + 45);
  }
  c.globalAlpha = 1;
  if (sent) {
    c.font = `28px ${GPT_FONT}`;
    const tw = c.measureText(GPT_ASK).width, bw = tw + 52, bx = R - bw + 20;
    const y = lerp(by, 300, lift);
    c.globalAlpha = smooth(clamp((gt - GPT_T.sendAt) / 0.2));
    c.fillStyle = '#2e3036'; roundRect(c, bx, y, bw, 66, 33); c.fill();
    c.fillStyle = '#f1f1ef'; c.fillText(GPT_ASK, bx + 26, y + 43);
    c.globalAlpha = 1;
    if (gt >= GPT_T.waitAt) {
      let said = '';
      for (const [t, str] of GPT_T.reply) if (gt >= t) said = str;
      c.font = `34px ${GPT_FONT}`; c.fillStyle = '#eeeeec';
      const lines = said ? wrapWords(c, said, R - L) : [''];
      lines.forEach((ln, i) => c.fillText(ln, L, 466 + i * 46));
      const last = lines[lines.length - 1], streamingR = gt >= GPT_T.reply[0][0] && gt < GPT_T.replyEnd;
      if (streamingR || blinkOn(GPT_T.waitAt)) c.fillRect(L + (last ? c.measureText(last).width + 8 : 0), 466 + (lines.length - 1) * 46 + 6, 22, 3.5);
    }
  }
  c.restore();
}

// where each word of a line sits (canvas px): [{ text, x, y (baseline), w, h (font px) }]
function wordBoxes(c, text, x, y, px) {
  const out = [];
  let cx = x;
  const space = c.measureText(' ').width;
  for (const w of text.split(' ')) {
    const ww = c.measureText(w).width;
    out.push({ text: w, x: cx, y, w: ww, h: px });
    cx += ww + space;
  }
  return out;
}
let cache = null;
function layout() {
  if (cache) return cache;
  const cv = document.createElement('canvas'); cv.width = 8; cv.height = 8;
  const c = cv.getContext('2d');
  const L = 156, R = LW - 156;
  c.font = `42px ${GPT_FONT}`;
  const greet = { text: GPT_GREET, x: L, y: 238, px: 42, color: '#eeeeec', words: wordBoxes(c, GPT_GREET, L, 238, 42) };
  c.font = `28px ${GPT_FONT}`;
  const tw = c.measureText(GPT_ASK).width, bw = tw + 52, bx = R - bw + 20;
  const ask = { text: GPT_ASK, bubble: { x: bx, y: 300, w: bw, h: 66, r: 33, fill: '#2e3036' }, x: bx + 26, y: 343, px: 28, color: '#f1f1ef', words: wordBoxes(c, GPT_ASK, bx + 26, 343, 28) };
  c.font = `34px ${GPT_FONT}`;
  const lines = wrapWords(c, GPT_REPLY, R - L);
  const reply = { text: GPT_REPLY, px: 34, color: '#eeeeec', lines: lines.map((ln, i) => ({ text: ln, x: L, y: 466 + i * 46, words: wordBoxes(c, ln, L, 466 + i * 46, 34) })) };
  const box = { x: L - 20, y: 596, w: R - L + 40, h: 70, r: 35, fill: '#25272c', placeholder: { text: 'Message', x: L + 14, y: 641, px: 27, color: '#6f737b' } };
  cache = { LW, LH, bg: '#141518', font: GPT_FONT, greet, ask, reply, box };
  return cache;
}
function rectFor(W, H) { const w = W, h = W * LH / LW; return { x: 0, y: (H - h) / 2, w, h }; }

AF.chat = { LW, LH, T: GPT_T, SEC: GPT_SEC, FONT: GPT_FONT, ASK: GPT_ASK, REPLY: GPT_REPLY, GREET: GPT_GREET, draw: drawGpt, layout, rectFor, wrapWords, roundRect };
})();
