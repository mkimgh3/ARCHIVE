// s9 right tool, right intent: three boards side by side, Sonnet, Opus and Fable, each with its own field. Sonnet's
// flaps all lean into one stream (straightforward tasks), Opus's into several (many operations, many parts), Fable's
// are loose and varied, so the rain spreads wide (divergent, many disciplines). Then: the right tool matters, but the
// intent of the question matters most; the boards dim and the words stay.
(() => {
'use strict';
const AF = window.AF, U = AF.util, ST = AF.STORY, COL = AF.COL;
const C = ST.HALF2.tools, H = () => AF.H2;
const GAP = 5.0;

AF.scene({
  id: 's9', title: 'Right tool, right intent', sec: 21, order: 9,
  enter(S) {
    const base = Object.assign({}, ST.BOARD, { scale: 0.4, ext: 0, slots: 9 });
    const fields = [AF.FIELD.scale(AF.FIELD.groove, -1), AF.FIELD.chan([-3.2, 0, 3.2]), AF.FIELD.noise(31, { amp: 0.95, lmin: 1.6, lmax: 3.4 })];
    const tens = [0.75, 0.7, 0.18];
    S.Bs = C.boards.map((b, i) => {
      const B = S.board(Object.assign({}, base, { x: (i - 1) * GAP, y: 0, field: fields[i], hinged: true, tension: tens[i] }));
      B.alpha = 0; B.labelAlpha = 0;
      return B;
    });
    const B0 = S.Bs[0];
    S.box = { x0: -GAP - 2.6, x1: GAP + 2.6, y0: B0.bottom - 2.1, y1: B0.top + 0.3 };
    S.cam.set(H().fit(S.box));
    S.dim = 1; S.lab = 0; S.post.trail = 0;
    S.anim(1.2, (k) => { for (const B of S.Bs) B.alpha = k; S.lab = k; });
    S.at(1.0, () => { S.rains = S.Bs.map((B, i) => S.rain({ board: B, rate: 190 })); });
    // the right tool … the intent matters most: the boards dim, the rain thins
    S.at(12.5, () => S.anim(2.2, (k) => { S.dim = 1 - 0.65 * k; for (const B of S.Bs) B.alpha = S.dim; for (const e of S.rains || []) e.rate = 190 * (1 - 0.7 * k); }));
  },
  draw(S, R) {
    const B0 = S.Bs[0];
    // where the rain lands: a bar per slot, so one stream, several streams and a wide spread read at a glance
    for (const B of S.Bs) {
      const mx = Math.max(8, ...B.counts);
      for (let k = 0; k < B.nb; k++) {
        const r = B.slotRect(k), h = (B.counts[k] / mx) * r.h * 0.92;
        if (h > 0.01) R.rect(r.x + r.w * 0.2, r.y + 0.02, r.w * 0.6, h, { fill: AF.mixHex(COL.sub, '#ffcf7a', B.counts[k] / mx), alpha: 0.85 * S.dim });
      }
    }
    C.boards.forEach((b, i) => {
      const x = (i - 1) * GAP, y = B0.bottom - 0.55, a = S.lab * S.dim;
      R.text(b.name, x, y, { font: 'mono', size: 0.62, align: 'center', color: COL.text, alpha: a, glow: 0.6 });
      R.text(b.role, x, y - 0.62, { size: 0.36, align: 'center', color: COL.textSoft, alpha: a });
      R.text(b.does, x, y - 1.1, { font: 'mono', size: 0.27, align: 'center', color: COL.sub, alpha: a * 0.9 });
    });
    H().caps(S, R, [[...C.caps[0], 0.3], [...C.caps[1], 11.2]]);
  },
});
})();
