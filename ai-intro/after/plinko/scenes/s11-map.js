// s11 AI speaks code; MCP is the map. The same maze: first the code it is written in shows through (to AI, code is a
// native language). Then MCP, a map of the maze. You stand outside it; Claude waits at its mouth (the user's board
// note, 30 Nov 2026: "have claude at the mouth of the maze and you before it, it's like claude is handing you the
// information instead of you retrieving it"). You ask for what you want and hand the request to Claude; the route
// lights up in cyan, Claude carries the request along it to the far end, the wall gets drawn, Claude comes back to
// the mouth and hands you the result. You never go into the maze.
(() => {
'use strict';
const AF = window.AF, U = AF.util, ST = AF.STORY, COL = AF.COL;
const C = ST.HALF2.map, H = () => AF.H2;
const T = { code: 0.8, codeOut: 6.2, map: 7.6, ask: 8.8, hand: [9.2, 9.8], route: [9.8, 11.0], go: [11.4, 13.4], drawn: 13.4,
  back: [13.9, 15.7], give: [15.9, 16.5] };
const YOU_OUT = 2.0;   // how far outside the mouth you stand

AF.scene({
  id: 's11', title: 'MCP: the map', sec: 19, order: 11,
  enter(S) {
    const M = (S.M = H().revit());
    const cells = M.path(M.start, M.goal).map(M.c);
    S.P = H().poly([[cells[0][0] - 1.1, cells[0][1]], ...cells, [cells[cells.length - 1][0] + 1.1, cells[cells.length - 1][1]]]);
    const b = M.box();
    S.box = { x0: b.x0 - 1.6 - YOU_OUT - 2.4, x1: b.x1 + 1.8, y0: b.y0 - 1.2, y1: b.y1 + 0.9 };   // room left of you for what you ask
    S.cam.set(H().fit(S.box));
    // the code the maze is written in: a line per row, typed in
    S.rows = Array.from({ length: M.rows }, (_, j) => C.code[(j * 3) % C.code.length]);
  },
  draw(S, R) {
    const M = S.M, P = S.P, t = S.t, h = H(), b = M.box();
    const codeA = h.k(t, T.code, T.code + 0.8) * (1 - h.k(t, T.codeOut, T.codeOut + 1));
    // the walls dim while the code shows, then come back
    h.drawMaze(R, M, { gap: h.revitGap(M), alpha: 1 - 0.7 * codeA });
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
    const [mx, my] = P.at(0), [ex, ey] = P.at(P.len), you = [mx - YOU_OUT, my];
    const showA = h.k(t, 0.3, 0.9);
    // you, outside the maze, and what you ask for
    h.ball(R, you[0], you[1], 0.16, { alpha: showA });
    R.text(ST.HALF2.maze.start, you[0], you[1] - 0.5, { font: 'mono', size: 0.3, align: 'center', color: COL.sub, alpha: showA });
    const askA = h.k(t, T.ask, T.ask + 0.4) * (1 - h.k(t, T.give[1], T.give[1] + 0.5));
    h.tag(R, `“${C.ask}”`, you[0] + 0.3, my + 0.9, { size: 0.32, alpha: askA });   // just above you
    // the request, handed from you to Claude at the mouth
    const hand = h.k(t, ...T.hand);
    if (hand > 0 && hand < 1) R.dot(U.lerp(you[0], mx, hand), my, 0.08, { color: COL.text, alpha: 0.9 });
    // the route lights up; Claude carries the request along it; the wall is drawn; Claude comes back to the mouth
    const ru = P.len * h.k(t, ...T.route);
    if (ru > 0) h.drawPoly(R, P.part(0, ru), { color: h.MAP, width: 0.08, alpha: 0.9 });
    const go = h.k(t, ...T.go), back = h.k(t, ...T.back);
    const cu = go < 1 ? P.len * go : P.len * (1 - back), [cx, cy] = P.at(cu);
    h.ball(R, cx, cy, 0.14, { rgb: '127,216,255', color: '#dff6ff', alpha: showA });
    R.text('Claude', cx, cy + 0.38, { font: 'mono', size: 0.26, align: 'center', color: h.MAP, alpha: showA });
    h.wallIcon(R, ex + 0.35, ey, h.k(t, T.drawn, T.drawn + 0.5));
    // carrying the result back: a green spark beside Claude on the way home
    if (go >= 1 && back > 0 && back < 1) R.dot(cx + 0.22, cy, 0.07, { color: h.GOOD, alpha: 0.95 });
    // Claude, back at the mouth, hands you the result
    const give = h.k(t, ...T.give);
    if (give > 0 && give < 1) h.ball(R, U.lerp(mx, you[0], give), my, 0.1, { rgb: '147,242,201', color: h.GOOD });
    if (t >= T.give[1]) h.tag(R, C.back, you[0] + 0.3, my + 0.9, { size: 0.32, color: h.GOOD, alpha: h.k(t, T.give[1], T.give[1] + 0.4) });
    h.caps(S, R, [[...C.caps[0], 0.3], [...C.caps[1], T.map]]);
  },
});
})();
