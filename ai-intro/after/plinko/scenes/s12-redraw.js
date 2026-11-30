// s12 redraw the maze: AI writes code as well as reading it, and the maze is code, so it can change the maze. For
// tasks we would rather do ourselves: tunnel through (the walls between you and the task fold away; one move), or
// bring the destination closer (another task, far off in the corner, slides over to sit beside you).
(() => {
'use strict';
const AF = window.AF, U = AF.util, ST = AF.STORY, COL = AF.COL;
const C = ST.HALF2.redraw, H = () => AF.H2;
const T = { edit: 1.4, cut: [2.4, 4.2], go: [4.6, 5.4], far: 7.8, slide: [9.6, 11.4], go2: [11.8, 12.4] };

// a small schedule: a table of rows, the second task
const sched = (R, x, y, a, s = 0.34) => {
  if (a <= 0.003) return;
  AF.H2.rect(R, x - s, y - s * 0.7, x + s, y + s * 0.7, { color: AF.H2.MAP, alpha: a, px: 1.5 });
  for (let k = 1; k < 4; k++) R.line(x - s, y - s * 0.7 + k * s * 0.35, x + s, y - s * 0.7 + k * s * 0.35, { color: AF.H2.MAP, px: 1, alpha: a * 0.7 });
  R.line(x - s * 0.3, y - s * 0.7, x - s * 0.3, y + s * 0.7, { color: AF.H2.MAP, px: 1, alpha: a * 0.7 });
};

AF.scene({
  id: 's12', title: 'Redraw the maze', sec: 17, order: 12,
  enter(S) {
    const M = (S.M = H().revit());
    const b = M.box();
    S.box = { x0: b.x0 - 1.8, x1: b.x1 + 1.8, y0: b.y0 - 1.0, y1: b.y1 + 0.9 };
    S.cam.set(H().fit(S.box));
    // the tunnel: the walls across your row, between you and the task
    S.cut = new Map();
    for (let i = 0; i < M.cols - 1; i++) if (M.walls.has(`v:${i},${M.mid}`)) S.cut.set(`v:${i},${M.mid}`, i);
    S.nCut = M.cols - 1;
    // the far task: the top-right cell, and the long way to it
    S.far = [M.cols - 1, 0];
    const cells = M.path(M.start, S.far).map(M.c);
    S.farP = H().poly([[cells[0][0] - 1.1, cells[0][1]], ...cells]);
  },
  draw(S, R) {
    const M = S.M, t = S.t, h = H(), b = M.box();
    const [sx, sy] = M.c(M.start), [gx, gy] = M.c(M.goal), you = [sx - 1.1, sy];
    const cutK = (i) => h.k(t, T.cut[0] + (i / S.nCut) * (T.cut[1] - T.cut[0] - 0.4), T.cut[0] + (i / S.nCut) * (T.cut[1] - T.cut[0] - 0.4) + 0.4);
    h.drawMaze(R, M, { gap: h.revitGap(M), fade: (k) => (S.cut.has(k) ? 1 - cutK(S.cut.get(k)) : 1) });
    // the edit, in code
    h.tag(R, 'maze.open(row = you, to = wall)', 0, b.y1 + 0.45, { size: 0.32, color: h.CODE, alpha: h.k(t, T.edit, T.edit + 0.4) * (1 - h.k(t, T.far - 0.6, T.far)) });
    // one move along the tunnel
    const go = h.k(t, ...T.go, U.ease.out);
    if (go > 0) h.drawPoly(R, [you, [lerpX(you[0], gx + 1.1, go), sy]], { color: h.GOOD, width: 0.09, alpha: 0.9 });
    h.wallIcon(R, gx + 1.45, gy, 0.45 + 0.55 * h.k(t, T.go[1], T.go[1] + 0.3));
    if (t > T.go[1]) h.tag(R, '1 move', (you[0] + gx) / 2, sy + 0.5, { size: 0.32, color: h.GOOD, alpha: h.k(t, T.go[1], T.go[1] + 0.4) * (1 - h.k(t, T.far - 0.4, T.far)) });
    // the far task: its long way shown dashed, then it slides over to sit just above you
    const farA = h.k(t, T.far, T.far + 0.6), sl = h.k(t, ...T.slide);
    const [fx0, fy0] = M.c(S.far), fx = U.lerp(fx0, you[0], sl), fy = U.lerp(fy0, sy + 1.2, sl);
    if (farA > 0) {
      h.drawPoly(R, S.farP.pts, { color: h.MAP, width: 0.05, alpha: 0.55 * farA * (1 - sl), dash: [0.12, 0.12] });
      R.text(`${S.farP.pts.length - 1} steps`, fx0 - 0.4, fy0 - 0.62, { font: 'mono', size: 0.3, align: 'center', color: h.MAP, alpha: farA * (1 - sl) });
      sched(R, fx, fy, farA);
      R.text(C.goal2, fx, fy + 0.45, { font: 'mono', size: 0.28, align: 'center', color: COL.sub, alpha: farA });
    }
    const go2 = h.k(t, ...T.go2);
    if (go2 > 0) { h.drawPoly(R, [you, [you[0], U.lerp(sy, sy + 0.95, go2)]], { color: h.GOOD, width: 0.09 }); }
    if (t > T.go2[1]) h.tag(R, '1 move', you[0] + 1.05, sy + 0.6, { size: 0.3, color: h.GOOD, alpha: h.k(t, T.go2[1], T.go2[1] + 0.4) });
    h.ball(R, ...(go > 0 && go < 1 ? [U.lerp(you[0], gx + 1.1, go), sy] : you), 0.16);
    h.caps(S, R, [[...C.caps[0], 0.3], [...C.caps[1], T.far]]);
  },
});
const lerpX = (a, b, k) => a + (b - a) * k;
})();
