(() => {
const AF = window.AF;
AF.scene({ id: 's0y', title: 'endless field check', sec: 20, dev: true,
  enter(S) {
    const B = S.B = S.board(Object.assign({ field: AF.FIELD.trained }, AF.STORY.BOARD, { ext: 12 }));
    S.cam.set({ x: 0, y: (B.bottom + B.top + 3.4) / 2, w: 11, h: B.H + 4.4 });
    S.rain({ x1: -14, x2: 14, y: B.spawnY, rate: 60 });
    S.res = []; S.hits = [];
    for (let k = 0; k < 16; k++) S.at(0.3 + k * 0.6, () => {
      const x = S.rand(B.left + 0.6, B.right - 0.6), th = S.rand(0, 6.28), id = 2000 + k * 53;
      const job = B.plan({ kind: 1, tok: id, x, y: B.spawnY, th, R: B.tokenR }, k);
      const tok = S.token({ id, x, y: B.spawnY, th, R: B.tokenR, pin: true });
      tok.want = k; job.release(tok); S.res.push(job);
    });
    B.onLand = (b, k) => { if (b.want !== undefined) S.hits.push([b.want, k]); };
  } });
})();
