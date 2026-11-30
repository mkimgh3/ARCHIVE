// s11 AI speaks code; MCP is the map. The same maze: first the code it is written in shows through (to AI, code is a
// native language). Then MCP, a map of the maze: you ask for what you want, the route lights up in cyan, Claude carries
// the request along it to the far end, the wall gets drawn, and the result comes back to you.
(() => {
'use strict';
const AF = window.AF, U = AF.util, ST = AF.STORY, COL = AF.COL;
const C = ST.HALF2.map, H = () => AF.H2;
const T = { code: 0.8, codeOut: 6.2, map: 7.6, ask: 8.8, route: [9.8, 11.0], go: [11.4, 13.0], drawn: 13.0, back: [13.6, 15.2] };

AF.scene({
  id: 's11', title: 'MCP: the map', sec: 19, order: 11,
  enter(S) {
    const M = (S.M = H().revit());
    const cells = M.path(M.start, M.goal).map(M.c);
    S.P = H().poly([[cells[0][0] - 1.1, cells[0][1]], ...cells, [cells[cells.length - 1][0] + 1.1, cells[cells.length - 1][1]]]);
    const b = M.box();
    S.box = { x0: b.x0 - 1.6, x1: b.x1 + 1.8, y0: b.y0 - 1.2, y1: b.y1 + 0.9 };
    S.cam.set(H().fit(S.box));
    // the code the maze is written in: a line per row, typed in
    S.rows = Array.from({ length: M.rows }, (_, j) => C.code[(j * 3) % C.code.length]);
  },
  draw(S, R) {
    const M = S.M, P = S.P, t = S.t, h = H(), b = M.box();
    const codeA = h.k(t, T.code, T.code + 0.8) * (1 - h.k(t, T.codeOut, T.codeOut + 1));
    // the walls dim while the code shows, then come back
    h.drawMaze(R, M, { gap: [[0, 3, 'l'], [10, 3, 'r']], alpha: 1 - 0.7 * codeA });
    S.rows.forEach((line, j) => {
      const n = Math.floor(U.clamp((t - T.code - j * 0.25) * 22, 0, line.length));
      if (n > 0) R.text(line.slice(0, n), b.x0 + 0.3, M.cy(j), { font: 'mono', size: 0.42, base: 'middle', color: h.CODE, alpha: codeA, glow: 0.5 });
    });
    // the map: a faint cyan grid over the maze and its name
    const mapA = h.k(t, T.map, T.map + 1);
    if (mapA > 0) {
      for (let i = 0; i <= M.cols; i++) R.line(b.x0 + i, b.y0, b.x0 + i, b.y1, { color: h.MAP, px: 1, alpha: 0.12 * mapA });
      for (let j = 0; j <= M.rows; j++) R.line(b.x0, b.y0 + j, b.x1, b.y0 + j, { color: h.MAP, px: 1, alpha: 0.12 * mapA });
      h.tag(R, 'MCP · map', b.x0 + 1.4, b.y1 + 0.45, { size: 0.36, color: h.MAP, alpha: mapA });
    }
    const [sx, sy] = P.at(0), [ex, ey] = P.at(P.len);
    // you, and what you ask for
    h.ball(R, sx, sy, 0.16, { alpha: h.k(t, 0.3, 0.9) });
    R.text(ST.HALF2.maze.start, sx, sy - 0.5, { font: 'mono', size: 0.3, align: 'center', color: COL.sub, alpha: h.k(t, 0.3, 0.9) });
    const askA = h.k(t, T.ask, T.ask + 0.4) * (1 - h.k(t, T.back[1], T.back[1] + 0.5));
    h.tag(R, `“${C.ask}”`, sx + 1.2, b.y0 - 0.6, { size: 0.32, alpha: askA });
    // the route lights up; the request runs along it; the wall is drawn; the result comes back
    const ru = P.len * h.k(t, ...T.route);
    if (ru > 0) h.drawPoly(R, P.part(0, ru), { color: h.MAP, width: 0.08, alpha: 0.9 });
    const go = h.k(t, ...T.go), back = h.k(t, ...T.back);
    if (go > 0 && go < 1) { const [x, y] = P.at(P.len * go); h.ball(R, x, y, 0.13, { rgb: '127,216,255', color: '#dff6ff' }); R.text('Claude', x, y + 0.35, { font: 'mono', size: 0.26, align: 'center', color: h.MAP }); }
    h.wallIcon(R, ex + 0.35, ey, h.k(t, T.drawn, T.drawn + 0.5));
    if (back > 0 && back < 1) { const [x, y] = P.at(P.len * (1 - back)); h.ball(R, x, y, 0.13, { rgb: '147,242,201', color: h.GOOD }); }
    if (t >= T.back[1]) h.tag(R, C.back, sx + 1.2, b.y0 - 0.6, { size: 0.32, color: h.GOOD, alpha: h.k(t, T.back[1], T.back[1] + 0.4) });
    h.caps(S, R, [[...C.caps[0], 0.3], [...C.caps[1], T.map]]);
  },
});
})();
