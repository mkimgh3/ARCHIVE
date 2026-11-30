// The second half's kit (s9–s15): captions, a camera that leaves room for them, mazes drawn as glowing vector lines,
// paths and walkers along them, labels. No scene here: the scenes are s9-tools.js … s15-shared.js.
// Look: the same dark vector display as the rest of the plinko layer (black, warm phosphor lines, VT323 labels).
(() => {
'use strict';
const AF = (window.AF = window.AF || {});
const U = AF.util, COL = AF.COL;
const { clamp, lerp } = U;

const H = (AF.H2 = {});
H.WALL = '#d9c9ad';        // maze walls: warm phosphor
H.PATH = '#ffcf7a';        // the route we walk by hand: amber
H.MAP = '#7fd8ff';         // the map's route: cyan
H.GOOD = COL.green;        // results, new paths
H.CODE = '#93f2c9';

// ---------- captions: a title and a sub, top centre, wrapped; caps = [[title, sub, at, out?], …] ----------
function wrap(ctx, s, maxW) {
  const out = []; let line = '';
  for (const w of String(s).split(' ')) {
    const t = line ? line + ' ' + w : w;
    if (line && ctx.measureText(t).width > maxW) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}
H.capTop = (R) => (R.W < R.H ? 0.05 : 0.06) * R.H;
H.caps = (S, R, caps) => {
  const c = R.ctx, port = R.W < R.H;
  const tpx = port ? clamp(R.W * 0.066, 19, 30) : clamp(R.W * 0.026, 22, 44), spx = tpx * 0.58;
  const maxW = Math.min(R.W - 32, port ? R.W : R.W * 0.62);
  // only the newest caption whose time has come shows (the one before fades out as it fades in)
  let cur = -1; caps.forEach((cp, i) => { if (S.t >= cp[2]) cur = i; });
  // a dark band behind the words, so whatever is drawn under them never fights them
  if (cur >= 0) {
    const bh = H.capTop(R) + tpx * 4.2 + spx * 2.6, g = c.createLinearGradient(0, 0, 0, bh);
    g.addColorStop(0, 'rgba(0,0,0,0.92)'); g.addColorStop(0.7, 'rgba(0,0,0,0.75)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.save(); c.globalAlpha = clamp((S.t - caps[0][2]) / 0.6); c.fillStyle = g; c.fillRect(0, 0, R.W, bh); c.restore();
  }
  caps.forEach((cp, i) => {
    const [title, sub, at, out] = cp;
    let a = clamp((S.t - at) / 0.6);
    if (i < cur) a *= 1 - clamp((S.t - caps[cur][2]) / 0.4);
    if (out !== undefined) a *= 1 - clamp((S.t - out) / 0.6);
    if (a <= 0.003) return;
    let y = H.capTop(R) + tpx;
    c.save(); c.font = `300 ${tpx}px ${AF.FONTS.sans}`;
    const tl = wrap(c, title, maxW);
    c.font = `300 ${spx}px ${AF.FONTS.sans}`;
    const sl = sub ? wrap(c, sub, maxW * 0.95) : [];
    c.restore();
    const rise = (1 - U.ease.out(a)) * 8;
    tl.forEach((l) => { R.screenText(l, R.W / 2, y + rise, { size: tpx, align: 'center', color: COL.text, alpha: a, glow: 0.9, fringe: true }); y += tpx * 1.15; });
    y += spx * 0.35;
    const sa = clamp((S.t - at - 0.5) / 0.7) * (a > 0 ? a / Math.max(a, 1e-3) : 0) * (i < cur ? 1 - clamp((S.t - caps[cur][2]) / 0.4) : 1) * (out !== undefined ? 1 - clamp((S.t - out) / 0.6) : 1);
    sl.forEach((l) => { R.screenText(l, R.W / 2, y + rise, { size: spx, align: 'center', color: COL.sub, alpha: sa }); y += spx * 1.3; });
  });
};
// a camera target that fits box { x0, y0, x1, y1 } (world) below the caption band
H.fit = (box, o = {}) => {
  const w = box.x1 - box.x0, h = box.y1 - box.y0, f = o.band ?? 0.26, pad = o.pad ?? 1.06;
  const hh = (h * pad) / (1 - f);
  return { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 + (hh - h * pad) / 2, w: w * pad, h: hh };
};

// ---------- mazes: cells (i, j), j = 0 the top row; x0, y0 = the top-left corner; cs = cell size ----------
// walls: h:i,j under cell (i, j); v:i,j right of cell (i, j). A seeded recursive backtracker, plus a few loops.
H.maze = (cols, rows, seed, o = {}) => {
  const r = U.rng(seed), cs = o.cs ?? 1, x0 = o.x0 ?? -(cols * cs) / 2, y0 = o.y0 ?? (rows * cs) / 2;
  const walls = new Set();
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { if (j < rows - 1) walls.add(`h:${i},${j}`); if (i < cols - 1) walls.add(`v:${i},${j}`); }
  const seen = new Set([`${o.si ?? 0},${o.sj ?? 0}`]), stack = [[o.si ?? 0, o.sj ?? 0]];
  const key = (a, b) => (a[0] === b[0] ? `h:${a[0]},${Math.min(a[1], b[1])}` : `v:${Math.min(a[0], b[0])},${a[1]}`);
  while (stack.length) {
    const [i, j] = stack[stack.length - 1];
    const nb = [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < cols && b < rows && !seen.has(`${a},${b}`));
    if (!nb.length) { stack.pop(); continue; }
    const n = nb[Math.floor(r() * nb.length)];
    walls.delete(key([i, j], n)); seen.add(`${n[0]},${n[1]}`); stack.push(n);
  }
  const loops = o.loops ?? 0, all = [...walls];
  for (let k = 0; k < loops && all.length; k++) walls.delete(all.splice(Math.floor(r() * all.length), 1)[0]);
  const M = { cols, rows, cs, x0, y0, walls, key, gone: new Map() };
  M.cx = (i) => x0 + (i + 0.5) * cs;
  M.cy = (j) => y0 - (j + 0.5) * cs;
  M.c = ([i, j]) => [M.cx(i), M.cy(j)];
  M.open = (a, b) => !walls.has(key(a, b));
  M.box = () => ({ x0, y0: y0 - rows * cs, x1: x0 + cols * cs, y1: y0 });
  // the shortest path from a to b through open walls (cells)
  M.path = (a, b) => {
    const prev = new Map([[`${a[0]},${a[1]}`, null]]), q = [a];
    while (q.length) {
      const c = q.shift();
      if (c[0] === b[0] && c[1] === b[1]) break;
      for (const n of [[c[0] + 1, c[1]], [c[0] - 1, c[1]], [c[0], c[1] + 1], [c[0], c[1] - 1]]) {
        const k = `${n[0]},${n[1]}`;
        if (n[0] < 0 || n[1] < 0 || n[0] >= cols || n[1] >= rows || prev.has(k) || !M.open(c, n)) continue;
        prev.set(k, c); q.push(n);
      }
    }
    const out = []; let c = b;
    while (c) { out.unshift(c); c = prev.get(`${c[0]},${c[1]}`); }
    return out;
  };
  // segments: [x1, y1, x2, y2, key]
  M.segs = () => {
    const out = [];
    for (const k of walls) {
      const [t, ij] = k.split(':'), [i, j] = ij.split(',').map(Number);
      if (t === 'h') out.push([x0 + i * cs, y0 - (j + 1) * cs, x0 + (i + 1) * cs, y0 - (j + 1) * cs, k]);
      else out.push([x0 + (i + 1) * cs, y0 - j * cs, x0 + (i + 1) * cs, y0 - (j + 1) * cs, k]);
    }
    return out;
  };
  return M;
};
// draw a maze's walls and its outline. o: alpha, color, px, dx, dy (offset), fade(key) → 0..1 (a wall going away),
// gap: [[i, j, side]] openings in the outline (side 'l' | 'r' | 't' | 'b')
H.drawMaze = (R, M, o = {}) => {
  const a = o.alpha ?? 1; if (a <= 0.003) return;
  const c = R.ctx, dx = o.dx || 0, dy = o.dy || 0, px = o.px ?? Math.max(1.2, 0.06 * M.cs * R.view.ppu);
  c.save(); c.strokeStyle = o.color || H.WALL; c.lineWidth = px; c.lineCap = 'round';
  // whole walls in one path; walls being taken away drawn one by one, shrinking from their middles
  c.globalAlpha = a; c.beginPath();
  const fading = [];
  for (const s of M.segs()) {
    const f = o.fade ? o.fade(s[4]) : 1;
    if (f <= 0) continue;
    if (f < 1) { fading.push([s, f]); continue; }
    c.moveTo(R.X(s[0] + dx), R.Y(s[1] + dy)); c.lineTo(R.X(s[2] + dx), R.Y(s[3] + dy));
  }
  c.stroke();
  for (const [s, f] of fading) {
    const mx = (s[0] + s[2]) / 2, my = (s[1] + s[3]) / 2;
    c.globalAlpha = a * f; c.beginPath();
    c.moveTo(R.X(lerp(mx, s[0], f) + dx), R.Y(lerp(my, s[1], f) + dy)); c.lineTo(R.X(lerp(mx, s[2], f) + dx), R.Y(lerp(my, s[3], f) + dy)); c.stroke();
  }
  // the outline, with its openings
  if (o.outline !== false) {
    c.globalAlpha = a; c.beginPath();
    const { x0, y0, cs, cols, rows } = M, gaps = o.gap || [];
    const side = (s, n, f) => { for (let k = 0; k < n; k++) { if (gaps.some((g) => g[2] === s && (s === 'l' || s === 'r' ? g[1] : g[0]) === k)) continue; const [p, q] = f(k); c.moveTo(R.X(p[0] + dx), R.Y(p[1] + dy)); c.lineTo(R.X(q[0] + dx), R.Y(q[1] + dy)); } };
    side('t', cols, (k) => [[x0 + k * cs, y0], [x0 + (k + 1) * cs, y0]]);
    side('b', cols, (k) => [[x0 + k * cs, y0 - rows * cs], [x0 + (k + 1) * cs, y0 - rows * cs]]);
    side('l', rows, (k) => [[x0, y0 - k * cs], [x0, y0 - (k + 1) * cs]]);
    side('r', rows, (k) => [[x0 + cols * cs, y0 - k * cs], [x0 + cols * cs, y0 - (k + 1) * cs]]);
    c.stroke();
  }
  c.restore();
};

// ---------- paths: polylines of world points; u = distance along ----------
H.poly = (pts) => {
  const d = [0];
  for (let k = 1; k < pts.length; k++) d.push(d[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
  const P = { pts, d, len: d[d.length - 1] };
  P.at = (u) => {
    u = clamp(u, 0, P.len);
    let k = 1; while (k < d.length - 1 && d[k] < u) k++;
    const f = d[k] === d[k - 1] ? 0 : (u - d[k - 1]) / (d[k] - d[k - 1]);
    return [lerp(pts[k - 1][0], pts[k][0], f), lerp(pts[k - 1][1], pts[k][1], f)];
  };
  // the part from u0 to u1
  P.part = (u0, u1) => {
    const out = [P.at(u0)];
    for (let k = 0; k < pts.length; k++) if (d[k] > u0 && d[k] < u1) out.push(pts[k]);
    out.push(P.at(u1));
    return out;
  };
  return P;
};
H.drawPoly = (R, pts, o = {}) => {
  if (pts.length < 2 || (o.alpha ?? 1) <= 0.003) return;
  const c = R.ctx; c.save(); c.globalAlpha = o.alpha ?? 1; c.strokeStyle = o.color || H.PATH; c.lineCap = 'round'; c.lineJoin = 'round';
  c.lineWidth = o.px ?? Math.max(1.5, (o.width ?? 0.08) * R.view.ppu);
  if (o.dash) c.setLineDash(o.dash.map((v) => v * R.view.ppu));
  c.beginPath(); c.moveTo(R.X(pts[0][0]), R.Y(pts[0][1])); for (let k = 1; k < pts.length; k++) c.lineTo(R.X(pts[k][0]), R.Y(pts[k][1])); c.stroke();
  c.restore();
};
// a glowing ball (the request, the person, Claude)
H.ball = (R, x, y, r, o = {}) => {
  const a = o.alpha ?? 1; if (a <= 0.003) return;
  R.glow(x, y, r * 4, { alpha: 0.35 * a, rgb: o.rgb || '255,214,160' });
  R.dot(x, y, r, { color: o.color || COL.text, alpha: a });
};
// a label in a thin box, at world x, y (centre); size in world units
H.tag = (R, s, x, y, o = {}) => {
  const a = o.alpha ?? 1; if (a <= 0.003 || !s) return;
  const size = o.size ?? 0.42, w = R.measure(s, size, 'mono') + size * 0.7, h = size * 1.15;
  if (o.box !== false) {
    R.path([[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]], { close: true, fill: 'rgba(0,0,0,0.82)', color: o.color || COL.sub, px: 1, alpha: a });
  }
  R.text(s, x, y, { font: 'mono', size, align: 'center', base: 'middle', color: o.color || COL.text, alpha: a, glow: o.glow ?? 0.3 });
};
// a click: a ring that opens and fades, k 0..1
H.click = (R, x, y, k, o = {}) => {
  if (k <= 0 || k >= 1) return;
  const c = R.ctx; c.save(); c.globalAlpha = (1 - k) * (o.alpha ?? 1); c.strokeStyle = o.color || H.PATH; c.lineWidth = 1.5;
  c.beginPath(); c.arc(R.X(x), R.Y(y), (0.15 + 0.5 * k) * R.view.ppu * (o.r ?? 1), 0, U.TAU); c.stroke(); c.restore();
};
// a rectangle outline (world), optional fill
H.rect = (R, x0, y0, x1, y1, o = {}) => R.path([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], { close: true, fill: o.fill, color: o.color || COL.sub, px: o.px ?? 1.2, alpha: o.alpha ?? 1 });
// a progress k in [0, 1] of time t over [a, b], eased
H.k = (t, a, b, e = U.ease.io) => e(clamp((t - a) / (b - a)));
})();
