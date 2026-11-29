// s0: an engine test (not part of the story; dev: true keeps it out of AF.BEATS). Shows lumpy tokens with ids
// dropping onto level flaps and rolling off (slow motion), the tilt colour map, rain, planned tokens landing in chosen
// slots, the sentence line taking the landed words, and the slot labels flipping to a new vocabulary.
(() => {
'use strict';
const AF = window.AF, U = AF.util;

AF.scene({
  id: 's0', title: 'Engine test', sec: 30, dev: true, order: -1,
  enter(S) {
    const B = (S.B = S.board({ x: 0, y: 0, tension: 0.5 }));
    const benchY = (S.benchY = B.top + 2.7);
    // three level flaps above the board, the board's own size and spring
    S.bench = [-0.75, 0, 0.75].map((x) => { const c = S.phys.fin(x, benchY, 0, { hl: B.hl, h: B.fh, hinged: true }); Object.assign(c, { K: B.flaps[0].c.K, C: B.flaps[0].c.C, I: B.flaps[0].c.I }); return c; });
    // the colour map: a strip of flaps from -TILT to +TILT
    S.strip = []; for (let i = 0; i <= 24; i++) { const a = (i / 24 - 0.5) * 2 * AF.TILT; S.strip.push({ x: -4.6 + (i / 24) * 9.2, y: B.top + 1.15, a, hl: B.hl * 1.15, glow: 0 }); }
    S.sent = S.line({ x: 0, y: benchY + 1.55, size: 0.36, maxW: 9.4, align: 'center' });
    S.sent.set(AF.STORY.PROMPT, 'normal', { instant: true });
    S.cam.set({ x: 0, y: benchY + 0.3, w: 1.95, h: 1.6 });
    S.phys.speed = 1.3;
    // tokens drop onto the level bench flaps, one after another
    const ids = AF.STORY.PROMPT.map((p) => p.id);
    for (let i = 0; i < 8; i++) S.at(0.4 + i * 0.75, () => {
      const c = S.bench[i % 3];
      S.token({ id: ids[i], x: c.x, y: benchY + 0.55, th: S.rand(0, U.TAU), R: B.tokenR, sc: 0 });
    });
    // pull back to the whole board; train the field in; rain; planned drops
    S.at(6.4, () => { S.cam.to({ x: 0, y: 1.6, w: 11.2, h: 20.2 }, 2.6, U.ease.io); S.anim(2, (k) => { S.phys.speed = U.lerp(1.3, 4.2, k); }); });
    S.at(7.0, () => B.setField(AF.FIELD.trained, 4.5));
    S.at(7.4, () => { S.rainE = S.rain({ board: B, rate: 55 }); });
    const words = ['It', 'predicts', 'next', 'word'];
    words.forEach((w, i) => S.at(9 + i * 2.4, () => {
      const k = B.slotOf(w), x = U.lerp(B.left + 1, B.right - 1, S.rng());
      const tok = S.token({ id: 4000 + i * 97, x, y: B.spawnY, th: S.rand(0, U.TAU), R: B.tokenR, lit: 1, pin: true });
      tok.want = k;
      B.drop(tok, k);
    }));
    B.onLand = (b, k) => {
      if (b.kind !== 1 || b.want === undefined) return;
      S.sent.add(B.labels[k].t, { from: { x: B.binX(k), y: B.bottom + 0.9 }, style: b.want === k ? 'lit' : 'draft' });
      S.landed = (S.landed || 0) + (b.want === k ? 1 : 0);
    };
    S.at(19.5, () => { B.setLabels(AF.STORY.AGENT.slots); S.rainE.rate = 160; });
    S.at(21.5, () => S.cam.to({ x: B.binX(B.slotOf('word')), y: B.bottom + 1.5, h: 4.2 }, 2.4));
    S.at(26.5, () => { S.cam.to({ x: 0, y: 1.6, w: 11.2, h: 20.2 }, 2.6); S.rainE.rate = 40; });
  },
  draw(S, R) {
    const B = S.B;
    R.flaps(S.strip, { lw: B.fh * 2.3 });
    R.text('−1.15', -4.6, B.top + 0.62, { font: 'mono', size: 0.3, align: 'center', color: AF.COL.sub });
    R.text('0', 0, B.top + 0.62, { font: 'mono', size: 0.3, align: 'center', color: AF.COL.sub });
    R.text('+1.15', 4.6, B.top + 0.62, { font: 'mono', size: 0.3, align: 'center', color: AF.COL.sub });
    R.text('tilt → colour', 0, B.top + 1.62, { font: 'mono', size: 0.32, align: 'center', color: AF.COL.mute });
    R.flaps(S.bench, { lw: B.fh * 2 });
    R.text('level flaps', 0, S.benchY - 0.42, { font: 'mono', size: 0.16, align: 'center', color: AF.COL.mute });
    R.screenText('ENGINE TEST  s0', R.W - 14, 26, { font: 'mono', size: 18, align: 'right', color: AF.COL.sub, alpha: 0.8 });
  },
});
})();
