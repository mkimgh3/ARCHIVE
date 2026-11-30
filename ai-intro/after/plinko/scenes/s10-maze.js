// s10 the computer as a maze: a 2D maze of glowing walls (Revit, say). You on the left, the task on the right: a
// wall, drawn. The ball walks the path by hand, a click at a time, stopping at each step of the task (Architecture
// tab, Wall, click start, click end, the type, done), its trail left behind in amber.
(() => {
'use strict';
const AF = window.AF, U = AF.util, ST = AF.STORY, COL = AF.COL;
const C = ST.HALF2.maze, H = () => AF.H2;

// the Revit maze, shared by s10–s13: 15 × 9 cells (it was 11 × 7; made more complex at the user's board note, 30 Nov
// 2026: "make maze more complex"), you at the left middle, the task at the right middle. Its path winds: 73 cells.
AF.H2.REVIT = { cols: 15, rows: 9, seed: 1966, loops: 2, mid: 4 };
AF.H2.revit = () => {
  const V = AF.H2.REVIT, M = AF.H2.maze(V.cols, V.rows, V.seed, { cs: 1, loops: V.loops, si: 0, sj: V.mid });
  M.mid = V.mid; M.start = [0, V.mid]; M.goal = [V.cols - 1, V.mid];
  return M;
};
// its two openings, at the start and the goal
AF.H2.revitGap = (M) => [[0, M.mid, 'l'], [M.cols - 1, M.mid, 'r']];

// The steps of the task as icons on the maze itself, where the walk stops for each (the user's note: "rather than
// labels 1 2 3, use icons on the maze itself"): the Architecture tab, the Wall tool, a click for the start, a click
// for the end (the wall's line drawn between them), the type typed in, done. Size in world units (a cell is 1).
const ICON = ['tab', 'wall', 'clickStart', 'clickEnd', 'type', 'done'];
const cursor = (R, x, y, s, st) => R.path([[x, y], [x, y - 0.95 * s], [x + 0.26 * s, y - 0.7 * s], [x + 0.46 * s, y - 1.1 * s],
  [x + 0.62 * s, y - 1.02 * s], [x + 0.42 * s, y - 0.62 * s], [x + 0.76 * s, y - 0.62 * s]], { close: true, fill: st.fill, color: st.color, px: st.px, alpha: st.alpha });
AF.H2.stepIcon = (R, kind, x, y, a, o = {}) => {
  if (a <= 0.003) return;
  const s = o.s ?? 0.34, color = o.color || AF.H2.PATH, st = { color, px: o.px ?? 1.6, alpha: a, fill: 'rgba(0,0,0,0.85)' };
  R.dot(x, y, s * 1.25, { color: '#000', alpha: 0.85 * a });                         // a dark spot behind it, over the trail
  if (kind === 'tab') {                                                                 // a ribbon tab
    AF.H2.rect(R, x - s, y - s * 0.62, x + s, y + s * 0.28, st);
    R.path([[x - s, y + s * 0.28], [x - s, y + s * 0.62], [x - s * 0.15, y + s * 0.62], [x - s * 0.15, y + s * 0.28]], { close: true, fill: color, color, px: st.px, alpha: a });
    R.line(x - s * 0.7, y - s * 0.17, x + s * 0.7, y - s * 0.17, { color, px: 1, alpha: a * 0.6 });
  } else if (kind === 'wall') {
    AF.H2.wallIcon(R, x, y, a, s);
  } else if (kind === 'clickStart') {                                                   // the pointer, a dot where it clicks
    R.dot(x - s * 0.35, y + s * 0.45, s * 0.16, { color, alpha: a });
    cursor(R, x - s * 0.35, y + s * 0.45, s * 1.05, st);
  } else if (kind === 'clickEnd') {                                                     // the line drawn from the first click
    R.line(x - s * 1.1, y + s * 0.45, x - s * 0.35, y + s * 0.45, { color, px: 2, alpha: a });
    R.dot(x - s * 1.1, y + s * 0.45, s * 0.13, { color, alpha: a });
    R.dot(x - s * 0.35, y + s * 0.45, s * 0.16, { color, alpha: a });
    cursor(R, x - s * 0.35, y + s * 0.45, s * 1.05, st);
  } else if (kind === 'type') {                                                         // a keyboard
    AF.H2.rect(R, x - s, y - s * 0.6, x + s, y + s * 0.6, st);
    for (let r = 0; r < 2; r++) for (let k = 0; k < 5; k++) {
      const kx = x - s * 0.78 + k * s * 0.39, ky = y + s * 0.3 - r * s * 0.36;
      R.path([[kx, ky], [kx + s * 0.26, ky], [kx + s * 0.26, ky - s * 0.22], [kx, ky - s * 0.22]], { close: true, fill: color, color, px: 0.8, alpha: a * 0.8 });
    }
    R.line(x - s * 0.5, y - s * 0.38, x + s * 0.5, y - s * 0.38, { color, px: 2, alpha: a * 0.8 });
  } else if (kind === 'done') {                                                         // a tick
    R.path([[x - s * 0.7, y], [x - s * 0.2, y - s * 0.5], [x + s * 0.75, y + s * 0.55]], { color: AF.H2.GOOD, px: 3, alpha: a });
  }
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
    // the long way round, walked in about nine and a half seconds whatever its length
    S.W = H().walk(P, S.stops, 2.6, Math.max(3.4, (P.len - 1.1) / 9.5), 0.75);
    const b = M.box();
    S.box = { x0: b.x0 - 1.6, x1: b.x1 + 1.8, y0: b.y0 - 0.9, y1: b.y1 + 0.4 };
    S.cam.set(H().fit(S.box));
    // the walls draw in, in a random order
    S.order = new Map(); [...M.walls].forEach((k) => S.order.set(k, S.rng()));
  },
  draw(S, R) {
    const M = S.M, P = S.P, t = S.t, h = H();
    h.drawMaze(R, M, { fade: (k) => U.clamp((t * 1.2 - S.order.get(k)) * 3), gap: h.revitGap(M), alpha: U.clamp(t * 2) });
    const [sx, sy] = M.c(M.start), [gx, gy] = M.c(M.goal);
    const w = S.W.at(t), a0 = h.k(t, 1.6, 2.2);
    // the trail walked so far, the ball
    if (w.u > 0) h.drawPoly(R, P.part(0, w.u), { color: h.PATH, width: 0.09, alpha: 0.85 });
    // the steps, as icons on the maze where the walk stops for each: faint ahead, amber once passed, bright (and
    // named under it) while the walk is there
    const iconA = h.k(t, 1.6, 2.4);
    S.stops.forEach((u, k) => {
      const [x, y] = P.at(u), cur = k === w.k, passed = k <= w.k, last = k === S.stops.length - 1;   // w.k: the last stop reached
      if (last) return;                                                // the goal shows its own tick
      if (cur) h.click(R, x, y, w.stopT / 0.6);
      h.stepIcon(R, ICON[k], x, y, iconA * (passed ? 1 : 0.32), { color: cur && w.stopT >= 0 ? COL.text : h.PATH });
      if (cur && w.stopT >= 0) R.text(C.steps[k], x, y - 0.62, { font: 'mono', size: 0.26, align: 'center', color: COL.text, alpha: U.clamp(w.stopT * 4), glow: 0.4 });
    });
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
