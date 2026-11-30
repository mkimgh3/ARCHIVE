// s14 from static to shapeable: intention. The shaped OS from s13; its walls show what they are, code (each wall a
// glyph), and settle back: the field we took for fixed can be seen through and changed, as far as imagination and
// foresight go. Then the prompt: what are you trying to do? A simple task: one short path, done. Something far-sighted,
// built together: paths branch out past the edges and new regions grow along them.
(() => {
'use strict';
const AF = window.AF, U = AF.util, ST = AF.STORY, COL = AF.COL;
const C = ST.HALF2.intent, H = () => AF.H2;
const T = { code: [0.8, 2.4], back: [5.0, 6.2], ask: 6.8, opts: 8.6, simple: [9.6, 10.3], far: 11.6, grow: [12.2, 18.5] };
const GLYPHS = '{}();=01<>[]/*+.:';
const NEAR = { FILES: [-4.4, 4.2], REVIT: [-4.4, 1.4], WORD: [-4.4, -1.4], PHOTOS: [-4.4, -4.2], EMAIL: [4.4, 2.8], TEAMS: [4.4, 0], BROWSER: [4.4, -2.8], SETTINGS: [0, 4.2] };

// the far-sighted build: branches out from you, each landing growing a new region and branching again (s15 reuses it)
AF.H2.tree = (t0) => {
  const h = AF.H2;
  const r = U.rng(42), nodes = [];
  const grow = (x, y, ang, depth, t0, len) => {
    const nx = x + Math.cos(ang) * len, ny = y + Math.sin(ang) * len, t1 = t0 + 0.9 + r() * 0.4;
    nodes.push({ x0: x, y0: y, x: nx, y: ny, t0, t1, depth, M: h.maze(4, 3, 900 + nodes.length * 13, { cs: 0.4, x0: -0.8, y0: 0.6, loops: 2 }) });
    if (depth < 2) for (const d of [-0.5, 0.45]) grow(nx, ny, ang + d + (r() - 0.5) * 0.3, depth + 1, t1 + 0.2, len * 0.7);
  };
  [0.35, 1.25, 2.0, 3.0, 4.1, 5.4].forEach((a, i) => grow(0, 0, a, 0, t0 + i * 0.25, 8.2));
  return nodes;
};

AF.H2.drawTree = (R, nodes, t, a = 1) => {
  const h = AF.H2;
  if (a <= 0.003) return;
  for (const nd of nodes) {
    const k = h.k(t, nd.t0, nd.t1, U.ease.out);
    if (k <= 0) continue;
    R.line(nd.x0, nd.y0, U.lerp(nd.x0, nd.x, k), U.lerp(nd.y0, nd.y, k), { color: h.GOOD, px: 1.8, alpha: 0.8 * a });
    const bk = h.k(t, nd.t1 - 0.1, nd.t1 + 0.5) * a;
    if (bk > 0) {
      h.rect(R, nd.x - 0.95, nd.y - 0.75, nd.x + 0.95, nd.y + 0.75, { fill: 'rgba(0,0,0,0.9)', color: 'rgba(0,0,0,0)', alpha: bk });
      h.drawMaze(R, nd.M, { dx: nd.x, dy: nd.y, color: h.GOOD, alpha: bk, px: 1.2 });
    }
  }
};
AF.scene({
  id: 's14', title: 'Intention', sec: 21, order: 14,
  enter(S) {
    const h = H();
    h.osEnd(S);
    S.tool = { name: ST.HALF2.os.newTool, M: S.toolM };
    S.nodes = AF.H2.tree(T.grow[0]);
    S.camA = h.fit({ x0: -6.7, x1: 6.7, y0: -7.6, y1: 5.8 });
    S.camB = h.fit({ x0: -16, x1: 16, y0: -14, y1: 13.5 });
    S.cam.set(h.fit({ x0: -6.7, x1: 6.7, y0: -5.9, y1: 5.8 }));
    S.at(T.ask - 0.4, () => S.cam.to(S.camA, 1.2));
    S.at(T.far, () => S.cam.to(S.camB, 5.5));
    S.glyph = new Map();
  },
  draw(S, R) {
    const t = S.t, h = H(), ck = h.k(t, ...T.code) * (1 - h.k(t, ...T.back));
    // the walls, and the code they are made of
    const glyphs = (M, dx, dy) => {
      if (ck <= 0.01) return;
      for (const s of M.segs()) {
        let g = S.glyph.get(s[4] + dx); if (!g) S.glyph.set(s[4] + dx, (g = GLYPHS[Math.floor(U.hashf(s[0] * 7.1 + s[1] * 3.3 + dx) * GLYPHS.length)]));
        if (U.hashf(s[0] + s[1] * 9 + Math.floor(t * 6)) < 0.08) g = GLYPHS[Math.floor(U.hashf(t + s[0]) * GLYPHS.length)];
        R.text(g, (s[0] + s[2]) / 2 + dx, (s[1] + s[3]) / 2 + dy, { font: 'mono', size: 0.42, align: 'center', base: 'middle', color: h.CODE, alpha: ck, glow: 0.4 });
      }
    };
    // far-sighted: branches and new regions growing out
    h.drawTree(R, S.nodes, t);
    for (const b of S.blocks) {
      const [x, y] = NEAR[b.name];
      h.drawBlock(R, b, x, y, 1, { dim: 1 - 0.85 * ck });
      glyphs(b.M, x, y);
    }
    h.drawBlock(R, S.tool, 0, -4.2, 1, { color: h.GOOD, dim: 1 - 0.85 * ck }); glyphs(S.tool.M, 0, -4.2);
    // the prompt, and its two answers
    const askA = h.k(t, T.ask, T.ask + 0.4), n = Math.floor(U.clamp((t - T.ask) * 16, 0, C.ask.length));
    if (n > 0) h.tag(R, '> ' + C.ask.slice(0, n) + (n < C.ask.length ? '_' : ''), 0, -6.4, { size: 0.42, alpha: askA });
    const oA = h.k(t, T.opts, T.opts + 0.5), simple = h.k(t, ...T.simple), far = h.k(t, T.far, T.far + 0.5);
    h.tag(R, C.simple, -3.2, -7.3, { size: 0.34, alpha: oA * (simple > 0 && t < T.far ? 1 : 0.6), color: simple > 0 && t < T.far ? h.PATH : COL.sub });
    h.tag(R, C.far, 3.0, -7.3, { size: 0.34, alpha: oA * (far > 0 ? 1 : 0.6), color: far > 0 ? h.GOOD : COL.sub });
    // a simple task: one short path, done
    if (simple > 0) { R.line(0, 0, U.lerp(0, -2.8, simple), U.lerp(0, 1.4, simple), { color: h.PATH, px: 2.5, alpha: 1 - 0.6 * h.k(t, T.far, T.far + 1) }); }
    h.ball(R, 0, 0, 0.22);
    R.text(ST.HALF2.os.you, 0, -0.62, { font: 'mono', size: 0.34, align: 'center', color: COL.text });
    h.caps(S, R, [[...C.caps[0], 0.3], [...C.caps[1], T.ask]]);
  },
});
})();
