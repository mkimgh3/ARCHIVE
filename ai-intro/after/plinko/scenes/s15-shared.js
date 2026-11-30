// s15 zoom out to the monitors, then the shared repository. The shaped environment pulls back into one monitor, in a
// wall of monitors, each with someone's own environment. Below them, a shared repository, like a shared amenity:
// what each person builds drops down into it, shelf by shelf; Claude moves along the shelves to see how others have
// done it, and what is there flows back up to the screens.
(() => {
'use strict';
const AF = window.AF, U = AF.util, ST = AF.STORY, COL = AF.COL;
const C = ST.HALF2.shared, H = () => AF.H2;
const T = { out: [0.6, 5.0], down: [7.4, 10.6], send: 9.4, close: [15.4, 17.6], claude: [17.4, 21.0], back: 20.4 };
const NEAR = { FILES: [-4.4, 4.2], REVIT: [-4.4, 1.4], WORD: [-4.4, -1.4], PHOTOS: [-4.4, -4.2], EMAIL: [4.4, 2.8], TEAMS: [4.4, 0], BROWSER: [4.4, -2.8], SETTINGS: [0, 4.2] };
const MX = 19, MY = 15, SW = 16.4, SH = 12.6;        // monitor spacing; screen size (world)
const REPO = { x0: -22, x1: 22, y0: -37, y1: -28.5 };

AF.scene({
  id: 's15', title: 'The shared repository', sec: 25, order: 15,
  enter(S) {
    const h = H();
    h.osEnd(S);
    S.tool = { name: ST.HALF2.os.newTool, M: S.toolM };
    // the other monitors: a hub and a few regions each, placed at random
    const r = U.rng(15);
    S.mons = [];
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const m = { x: i * MX, y: -j * MY, own: i === 0 && j === 0, blocks: [] };
      if (!m.own) {
        const n = 4 + Math.floor(r() * 4), taken = [];
        for (let k = 0; k < n; k++) {
          let p; for (let q = 0; q < 30; q++) { p = [(r() - 0.5) * (SW - 4), (r() - 0.5) * (SH - 3.6)]; if (Math.hypot(p[0], p[1]) > 2.6 && taken.every((o) => Math.abs(o[0] - p[0]) > 3.6 || Math.abs(o[1] - p[1]) > 2.8)) break; }
          taken.push(p);
          m.blocks.push({ p, M: h.maze(6, 4, 4000 + S.mons.length * 31 + k, { cs: 0.5, x0: -1.5, y0: 1, loops: 3 }) });
        }
      }
      S.mons.push(m);
    }
    // the shelves: what people send down, in arrival order
    S.items = C.items.map((name, k) => ({ name, m: S.mons[(k * 5) % 9], t: T.send + k * 0.55, x: REPO.x0 + 4 + (k % 6) * 7.2, y: k < 6 ? REPO.y1 - 2.6 : REPO.y1 - 5.6 }));
    S.camOwn = h.fit({ x0: -SW / 2 - 0.6, x1: SW / 2 + 0.6, y0: -SH / 2 - 0.8, y1: SH / 2 + 0.6 });
    S.camWall = h.fit({ x0: -MX - SW / 2 - 1.5, x1: MX + SW / 2 + 1.5, y0: -MY - SH / 2 - 2.6, y1: MY + SH / 2 + 1 });
    S.camAll = h.fit({ x0: REPO.x0 - 6, x1: REPO.x1 + 6, y0: REPO.y0 - 1.5, y1: MY + SH / 2 + 1 }, { band: 0.2 });
    // it opens where s14 left off: the far-sighted build, fading as the view pulls back
    S.nodes = h.tree(-100);
    S.cam.set(h.fit({ x0: -16, x1: 16, y0: -14, y1: 13.5 }));
    S.camRepo = h.fit({ x0: REPO.x0 - 1.5, x1: REPO.x1 + 1.5, y0: REPO.y0 - 1, y1: REPO.y1 + 4.5 });
    S.at(T.close[0], () => S.cam.to(S.camRepo, T.close[1] - T.close[0]));
    S.at(T.out[0], () => S.cam.to(S.camWall, T.out[1] - T.out[0]));
    S.at(T.down[0], () => S.cam.to(S.camAll, T.down[1] - T.down[0]));
  },
  draw(S, R) {
    const t = S.t, h = H(), c = R.ctx;
    const frameA = h.k(t, 0.8, 2.4);
    h.drawTree(R, S.nodes, 100, 1 - h.k(t, 0.2, 1.8));
    // the risers: from each screen down to the repository
    const repA = h.k(t, T.down[0] + 0.8, T.down[1]);
    for (const m of S.mons) {
      const bx = m.x, by = m.y - SH / 2 - 1.6;
      R.line(bx, by, bx, REPO.y1, { color: h.MAP, px: 1, alpha: 0.25 * repA });
    }
    // monitors: a bezel, a screen, a stand; inside, an environment
    for (const m of S.mons) {
      const a = m.own ? 1 : frameA;
      if (a <= 0.003) continue;
      const x0 = R.X(m.x - SW / 2 - 0.7), y0 = R.Y(m.y + SH / 2 + 0.7), w = (SW + 1.4) * R.view.ppu, hh = (SH + 1.4) * R.view.ppu;
      c.save(); c.globalAlpha = frameA; c.strokeStyle = COL.sub; c.lineWidth = 1.5; c.beginPath();
      c.roundRect ? c.roundRect(x0, y0, w, hh, 0.9 * R.view.ppu) : c.rect(x0, y0, w, hh); c.stroke();
      c.strokeStyle = COL.mute; c.beginPath();
      c.roundRect ? c.roundRect(R.X(m.x - SW / 2), R.Y(m.y + SH / 2), SW * R.view.ppu, SH * R.view.ppu, 0.6 * R.view.ppu) : 0; c.stroke(); c.restore();
      R.path([[m.x - 1.2, m.y - SH / 2 - 0.7], [m.x - 2, m.y - SH / 2 - 1.6], [m.x + 2, m.y - SH / 2 - 1.6], [m.x + 1.2, m.y - SH / 2 - 0.7]], { color: COL.mute, px: 1.2, alpha: frameA });
      if (m.own) {
        for (const b of S.blocks) { const [x, y] = NEAR[b.name]; R.line(0, 0, x * 0.6, y * 0.6, { color: h.GOOD, px: 1.6, alpha: 0.7 }); h.drawBlock(R, b, x, y, 1); }
        h.drawBlock(R, S.tool, 0, -4.2, 1, { color: h.GOOD });
        h.ball(R, 0, 0, 0.22);
      } else {
        for (const b of m.blocks) { R.line(m.x, m.y, m.x + b.p[0], m.y + b.p[1], { color: h.GOOD, px: 1.2, alpha: 0.6 * a }); h.rect(R, m.x + b.p[0] - 1.6, m.y + b.p[1] - 1.1, m.x + b.p[0] + 1.6, m.y + b.p[1] + 1.1, { fill: 'rgba(0,0,0,0.9)', color: 'rgba(0,0,0,0)', alpha: a }); h.drawMaze(R, b.M, { dx: m.x + b.p[0], dy: m.y + b.p[1], alpha: a, px: 1 }); }
        // someone at work: their dot runs out and back along one path
        const nb = m.blocks.length, b = m.blocks[(((Math.floor(t / 2.3) + S.mons.indexOf(m)) % nb) + nb) % nb], ph = (t / 2.3) % 1, k = 1 - Math.abs(ph * 2 - 1);
        h.ball(R, m.x + b.p[0] * k * 0.8, m.y + b.p[1] * k * 0.8, 0.22, { alpha: a });
        h.ball(R, m.x, m.y, 0.22, { alpha: a });
      }
    }
    // the repository: a long shelf unit, its name over it
    if (repA > 0) {
      h.rect(R, REPO.x0, REPO.y0, REPO.x1, REPO.y1, { color: h.MAP, px: 1.8, alpha: repA, fill: 'rgba(0,10,16,0.9)' });
      R.line(REPO.x0, REPO.y1 - 3.2, REPO.x1, REPO.y1 - 3.2, { color: h.MAP, px: 1, alpha: 0.5 * repA });
      R.text(C.repo, 0, REPO.y1 + 0.9, { font: 'mono', size: 1.25, align: 'center', color: h.MAP, alpha: repA, glow: 0.7 });
    }
    // what people send down, landing on the shelves
    for (const it of S.items) {
      const k = h.k(t, it.t, it.t + 1.3, U.ease.in);
      if (k <= 0) continue;
      const sx = it.m.x, sy = it.m.y - SH / 2 - 1.6;
      if (k < 1) h.ball(R, U.lerp(sx, it.x, k * k), U.lerp(sy, it.y, k), 0.35, { rgb: '127,216,255', color: '#dff6ff' });
      else h.tag(R, it.name, it.x, it.y, { size: 0.7, color: COL.text, alpha: h.k(t, it.t + 1.3, it.t + 1.7) });
    }
    // Claude along the shelves; then what is there flows back up to the screens
    const ck = h.k(t, ...T.claude, U.ease.lin);
    if (ck > 0 && ck < 1) {
      const row = ck < 0.5 ? 0 : 1, u = row ? (ck - 0.5) * 2 : ck * 2;
      const x = U.lerp(REPO.x0 + 2, REPO.x1 - 2, row ? 1 - u : u), y = row ? REPO.y1 - 4.4 : REPO.y1 - 1.4;
      h.ball(R, x, y, 0.4, { rgb: '127,216,255', color: '#dff6ff' });
      R.text('Claude', x, y + 0.8, { font: 'mono', size: 0.8, align: 'center', color: h.MAP });
    }
    S.mons.forEach((m, i) => {
      const k = h.k(t, T.back + i * 0.25, T.back + i * 0.25 + 1.4, U.ease.out);
      if (k > 0 && k < 1) h.ball(R, U.lerp(REPO.x0 + 4 + (i % 6) * 7.2, m.x, k), U.lerp(REPO.y1 - 1, m.y - SH / 2 - 1.6, k), 0.35, { rgb: '147,242,201', color: h.GOOD });
    });
    h.caps(S, R, [[...C.caps[0], 1.4], [...C.caps[1], T.down[0] + 0.6]]);
  },
});
})();
