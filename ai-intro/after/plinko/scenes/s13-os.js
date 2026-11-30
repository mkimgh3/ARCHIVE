// s13 the OS is the whole maze: zoom out from the Revit maze to a big one, the OS, with a region for each app and
// function and you at the centre. Until now we walked to each one ourselves (long winding trails). Then we shape it:
// the big maze folds away, the regions slide in close around you, regrouped our way (project, people), straight new
// paths reach each one, and a new tool is built.
(() => {
'use strict';
const AF = window.AF, U = AF.util, ST = AF.STORY, COL = AF.COL;
const C = ST.HALF2.os, H = () => AF.H2;
const T = { zoom: [0.6, 3.6], walk: 4.0, shape: 11.2, fold: [11.6, 13.0], move: [12.0, 14.6], groups: 14.4, paths: [15.0, 16.6], tool: [17.0, 18.6] };
const BW = 3, BH = 2;   // a region: 6 × 4 cells of 0.5

// where each region sits: first spread over the OS (3 × 3, you in the middle), then close around you, regrouped
const FAR = { FILES: [-7, 5.5], REVIT: [0, 5.5], EMAIL: [7, 5.5], TEAMS: [7, 0], WORD: [-7, 0], BROWSER: [7, -5.5], PHOTOS: [-7, -5.5], SETTINGS: [0, -5.5] };
const NEAR = { FILES: [-4.4, 4.2], REVIT: [-4.4, 1.4], WORD: [-4.4, -1.4], PHOTOS: [-4.4, -4.2], EMAIL: [4.4, 2.8], TEAMS: [4.4, 0], BROWSER: [4.4, -2.8], SETTINGS: [0, 4.2] };
const GROUPS = [{ name: 0, keys: ['FILES', 'REVIT', 'WORD', 'PHOTOS'] }, { name: 1, keys: ['EMAIL', 'TEAMS', 'BROWSER'] }];
const TOOL = [0, -4.2];

AF.H2.osEnd = (S) => {   // the shaped OS as s13 leaves it (s14 starts from it)
  // Revit's region is the Revit maze of s10–s12, shrunk (same seed, same walls)
  const V = AF.H2.REVIT, rv = Math.min(BW / V.cols, BH / V.rows);
  S.blocks = C.regions.map((name, i) => ({ name, M: name === 'REVIT' ? AF.H2.maze(V.cols, V.rows, V.seed, { cs: rv, x0: -(V.cols * rv) / 2, y0: (V.rows * rv) / 2, loops: V.loops, si: 0, sj: V.mid }) : AF.H2.maze(6, 4, 300 + i * 17, { cs: 0.5, x0: -BW / 2, y0: BH / 2, loops: 3 }), far: FAR[name], near: NEAR[name] }));
  S.toolM = AF.H2.maze(6, 4, 777, { cs: 0.5, x0: -BW / 2, y0: BH / 2, loops: 3 });
};
AF.H2.drawBlock = (R, b, x, y, a, o = {}) => {
  if (a <= 0.003) return;
  AF.H2.rect(R, x - BW / 2 - 0.12, y - BH / 2 - 0.12, x + BW / 2 + 0.12, y + BH / 2 + 0.12, { fill: 'rgba(0,0,0,0.92)', color: 'rgba(0,0,0,0)', alpha: a });
  AF.H2.drawMaze(R, b.M, { dx: x, dy: y, alpha: a * (o.dim ?? 1), px: o.px ?? 1.3, fade: o.fade, color: o.color });
  R.text(b.name, x, y + BH / 2 + 0.32, { font: 'mono', size: 0.36, align: 'center', color: o.color || COL.text, alpha: a, glow: 0.4 });
};
AF.H2.groupBox = (R, keys, pos, name, a) => {
  if (a <= 0.003) return;
  const xs = keys.map((k) => pos(k)[0]), ys = keys.map((k) => pos(k)[1]);
  const x0 = Math.min(...xs) - BW / 2 - 0.4, x1 = Math.max(...xs) + BW / 2 + 0.4, y0 = Math.min(...ys) - BH / 2 - 0.4, y1 = Math.max(...ys) + BH / 2 + 0.75;
  R.path([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], { close: true, color: AF.H2.MAP, px: 1.2, alpha: a * 0.7 });
  R.text(name, x0 + 0.15, y0 - 0.35, { font: 'mono', size: 0.3, color: AF.H2.MAP, alpha: a });
};

AF.scene({
  id: 's13', title: 'The OS is the whole maze', sec: 22, order: 13,
  enter(S) {
    const h = H();
    h.osEnd(S);
    // the OS: one big maze behind the regions (21 × 16 cells of 1), you at its centre
    S.big = h.maze(21, 16, 2026, { cs: 1, x0: -10.5, y0: 8, loops: 30 });
    const cellOf = ([x, y]) => [U.clamp(Math.floor(x + 10.5), 0, 20), U.clamp(Math.floor(8 - y), 0, 15)];
    const mid = [10, 8];
    // the long ways round: you to FILES, then to EMAIL (to the near edge of each region)
    const way = (from, to) => S.big.path(from, to).map(S.big.c);
    const f = cellOf([FAR.FILES[0] + 1.5, FAR.FILES[1] - 1.6]), e = cellOf([FAR.EMAIL[0] - 1.5, FAR.EMAIL[1] - 1.6]);
    S.walk = h.poly([...way(mid, f), ...way(f, e).slice(1)]);
    S.walkT = [T.walk, T.walk + S.walk.len / 9];
    // camera: from the Revit region (as the last beat left it) out to the whole OS, then in to the shaped one
    S.camFar = h.fit({ x0: -10.9, x1: 10.9, y0: -8.4, y1: 8.4 });
    S.camNear = h.fit({ x0: -6.7, x1: 6.7, y0: -5.9, y1: 5.8 });
    S.cam.set(h.fit({ x0: -BW / 2 - 0.6, x1: BW / 2 + 0.6, y0: FAR.REVIT[1] - BH / 2 - 0.5, y1: FAR.REVIT[1] + BH / 2 + 0.7 }));
    S.at(T.zoom[0], () => S.cam.to(S.camFar, T.zoom[1] - T.zoom[0]));
    S.at(T.move[0], () => S.cam.to(S.camNear, T.move[1] - T.move[0]));
  },
  draw(S, R) {
    const t = S.t, h = H();
    const fold = h.k(t, ...T.fold), mv = h.k(t, ...T.move);
    const pos = (name) => { const b = S.blocks.find((q) => q.name === name); return [U.lerp(b.far[0], b.near[0], mv), U.lerp(b.far[1], b.near[1], mv)]; };
    // the OS maze, folding away from the middle out
    if (fold < 1) h.drawMaze(R, S.big, { alpha: 0.55 * h.k(t, 0.8, 2.2) * (1 - fold), px: 1.1 });
    // the long walks
    const wk = h.k(t, ...S.walkT, U.ease.lin);
    if (wk > 0) h.drawPoly(R, S.walk.part(0, S.walk.len * wk), { color: h.PATH, width: 0.1, alpha: 0.85 * (1 - fold) });
    // groups
    GROUPS.forEach((g) => h.groupBox(R, g.keys, pos, C.groups[g.name], h.k(t, T.groups, T.groups + 0.8)));
    // new straight paths from you to each region
    const pk = h.k(t, ...T.paths);
    if (pk > 0) S.blocks.forEach((b, i) => {
      const [x, y] = pos(b.name), k = U.clamp(pk * 1.6 - i * 0.08);
      const ex = x - Math.sign(x) * (Math.abs(x) > 0.1 ? BW / 2 + 0.12 : 0), ey = Math.abs(x) > 0.1 ? y : y - Math.sign(y) * (BH / 2 + 0.12);
      if (k > 0) R.line(0, 0, U.lerp(0, ex, k), U.lerp(0, ey, k), { color: h.GOOD, px: 2, alpha: 0.85 });
    });
    S.blocks.forEach((b) => { const [x, y] = pos(b.name); h.drawBlock(R, b, x, y, 1, { color: b.name === 'REVIT' && t < T.zoom[1] ? h.WALL : undefined }); });
    // a new tool, built: its walls draw in, a path reaches it
    const tk = h.k(t, ...T.tool);
    if (tk > 0) {
      h.drawBlock(R, { name: C.newTool, M: S.toolM }, TOOL[0], TOOL[1], 1, { color: h.GOOD, fade: (key) => U.clamp(tk * 2 - (key.length % 7) / 7) });
      R.line(0, -0.3, 0, U.lerp(-0.3, TOOL[1] + BH / 2 + 0.12, tk), { color: h.GOOD, px: 2, alpha: 0.85 });
    }
    // you, at the centre
    const yk = h.k(t, 1.6, 2.6);
    h.ball(R, 0, 0, 0.22 * (1 + 0.3 * (1 - mv)), { alpha: yk });
    R.text(C.you, 0, -0.62, { font: 'mono', size: 0.34, align: 'center', color: COL.text, alpha: yk });
    if (wk > 0 && wk < 1) { const [x, y] = S.walk.at(S.walk.len * wk); h.ball(R, x, y, 0.2); }
    h.caps(S, R, [[...C.caps[0], 0.8], [...C.caps[1], T.shape]]);
  },
});
})();
