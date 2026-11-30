// s10 the computer as a maze: a 2D maze of glowing walls (Revit, say). You on the left, the task on the right: a
// wall, drawn. The ball walks the path by hand, a click at a time, stopping at each step of the task (Architecture
// tab, Wall, click start, click end, the type, done), its trail left behind in amber.
(() => {
'use strict';
const AF = window.AF, U = AF.util, ST = AF.STORY, COL = AF.COL;
const C = ST.HALF2.maze, H = () => AF.H2;

// the Revit maze, shared by s10–s13: 11 × 7 cells, you at the left middle, the task at the right middle
AF.H2.revit = () => {
  const M = AF.H2.maze(11, 7, 1966, { cs: 1, loops: 4, si: 0, sj: 3 });
  M.start = [0, 3]; M.goal = [10, 3];
  return M;
};
// a walk along a path with stops: speed in world units per second, a pause at each stop; t → { u, stop, k }
AF.H2.walk = (P, stops, t0, speed, pause) => {
  const seg = []; let t = t0, u = 0;
  for (const s of stops) { const d = (s - u) / speed; seg.push({ t0: t, t1: t + d, u0: u, u1: s, p1: t + d + pause }); t += d + pause; u = s; }
  const at = (tt) => {
    for (let k = 0; k < seg.length; k++) {
      const g = seg[k];
      if (tt < g.t0) return { u: g.u0, k: k - 1, stopT: -1 };
      if (tt < g.t1) return { u: U.lerp(g.u0, g.u1, U.ease.sine((tt - g.t0) / (g.t1 - g.t0))), k: k - 1, stopT: -1 };
      if (tt < g.p1) return { u: g.u1, k, stopT: tt - g.t1 };
    }
    return { u: P.len, k: seg.length - 1, stopT: 99 };
  };
  return { seg, at, end: t };
};
// the task's end: a short wall, drawn, in plan (two lines, hatched)
AF.H2.wallIcon = (R, x, y, a, s = 0.36) => {
  if (a <= 0.003) return;
  AF.H2.rect(R, x - s, y - s * 0.28, x + s, y + s * 0.28, { color: AF.H2.GOOD, alpha: a, px: 1.6 });
  for (let k = -2; k <= 2; k++) R.line(x + k * s * 0.32 - s * 0.12, y - s * 0.28, x + k * s * 0.32 + s * 0.12, y + s * 0.28, { color: AF.H2.GOOD, px: 1, alpha: a * 0.7 });
};

AF.scene({
  id: 's10', title: 'The maze', sec: 18, order: 10,
  enter(S) {
    const M = (S.M = H().revit());
    const cells = M.path(M.start, M.goal).map(M.c);
    // from just outside the left opening to just outside the right one
    const P = (S.P = H().poly([[cells[0][0] - 1.1, cells[0][1]], ...cells, [cells[cells.length - 1][0] + 1.1, cells[cells.length - 1][1]]]));
    S.stops = C.steps.map((_, k) => 1.1 + ((P.len - 1.1) * (k + 1)) / C.steps.length);
    S.W = H().walk(P, S.stops, 2.6, 3.4, 0.75);
    const b = M.box();
    S.box = { x0: b.x0 - 1.6, x1: b.x1 + 1.8, y0: b.y0 - 1.9, y1: b.y1 + 0.4 };
    S.cam.set(H().fit(S.box));
    // the walls draw in, in a random order
    S.order = new Map(); [...M.walls].forEach((k) => S.order.set(k, S.rng()));
  },
  draw(S, R) {
    const M = S.M, P = S.P, t = S.t, h = H();
    h.drawMaze(R, M, { fade: (k) => U.clamp((t * 1.2 - S.order.get(k)) * 3), gap: [[0, 3, 'l'], [10, 3, 'r']], alpha: U.clamp(t * 2) });
    const [sx, sy] = M.c(M.start), [gx, gy] = M.c(M.goal);
    const w = S.W.at(t), a0 = h.k(t, 1.6, 2.2);
    // the trail walked so far, the steps passed, the ball
    if (w.u > 0) h.drawPoly(R, P.part(0, w.u), { color: h.PATH, width: 0.09, alpha: 0.85 });
    S.stops.forEach((u, k) => {
      if (k > w.k) return;
      const [x, y] = P.at(u), last = k === S.stops.length - 1;
      if (k === w.k) h.click(R, x, y, w.stopT / 0.6);
      if (!last) { R.dot(x, y, 0.2, { color: '#000', alpha: 0.9 }); R.text(String(k + 1), x, y, { font: 'mono', size: 0.32, align: 'center', base: 'middle', color: k === w.k ? COL.text : h.PATH, glow: 0.5 }); }
    });
    // the clicks so far, as a log under the maze
    const b = M.box(), logY = b.y0 - 0.75, items = C.steps.slice(0, Math.max(0, w.k + 1));
    // two rows of three, each centred
    const sz = 0.36, sep = '  ›  ';
    for (let row = 0; row < 2; row++) {
      const ks = [0, 1, 2].map((q) => row * 3 + q), strs = ks.map((k) => `${k + 1} ${C.steps[k]}` + (k % 3 < 2 ? sep : ''));
      let x = -strs.reduce((m, q) => m + R.measure(q, sz, 'mono'), 0) / 2;
      ks.forEach((k, q) => {
        if (k < items.length) R.text(strs[q], x, logY - row * 0.55, { font: 'mono', size: sz, color: k === w.k ? COL.text : COL.sub, alpha: k === w.k ? U.clamp(w.stopT * 4 + (w.stopT < 0 ? 1 : 0)) : 0.8, glow: k === w.k ? 0.4 : 0 });
        x += R.measure(strs[q], sz, 'mono');
      });
    }
    h.wallIcon(R, gx + 1.45, gy, h.k(t, 1.2, 1.8) * (w.k >= S.stops.length - 1 ? 1 : 0.45));
    R.text(C.goal, gx + 1.6, gy - 0.75, { font: 'mono', size: 0.3, align: 'center', color: COL.sub, alpha: h.k(t, 1.2, 1.8) });
    const [bx, by] = P.at(w.u);
    h.ball(R, bx, by, 0.16, { alpha: a0 });
    R.text(C.start, sx - 1.1, sy - 0.55, { font: 'mono', size: 0.3, align: 'center', color: COL.sub, alpha: a0 * (1 - h.k(t, 2.6, 3.2)) });
    if (w.k >= S.stops.length - 1 && w.stopT >= 0) h.tag(R, `✓ ${C.steps[C.steps.length - 1]}`, gx + 1.45, gy + 0.6, { size: 0.32, color: h.GOOD, alpha: U.clamp(w.stopT * 3) });
    h.caps(S, R, [[...C.caps[0], 0.3]]);
  },
});
})();
