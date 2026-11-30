// The wall's moving pictures: ComfyUI's clips playing on real screens of the wall (on by default since 30 Nov 2026;
// ?noclips in the address turns them off, to see the wall with its still photos only).
//
// media/clips/test/wall.json (made by tools/clip_strips.py):
//   {"fps": 8, "clips": [{"id": "...", "near": "<id>-near.jpg", "far": "<id>-far.jpg", "frames": 16,
//                         "days": ["2017-06-11", ...], "screens": [[sharp, layer, slot], ...]}]}
// near: the clip as a strip of 192×144 frames; far: the same as 64×48 frames.
// days: by date, the day's own photo. screens: by what a screen shows (__opening.sources()): its sharp tile (-1: none)
// and its year-atlas layer and slot, for screens that borrow a photo and for the screens that are no day.
//
// Each listed day's sharp copy (its tile in near-N.jpg) and its small copy (its tile in the year's atlas) are
// overwritten with the clip's current frame, 8 times a second. Screens elsewhere on the wall that reuse that photo
// (mirrored, cropped, tinted) move with it. With ?noclips in the address this file does nothing.
(function () {
  if (/[?&]noclips\b/.test(location.search)) return;
  const DIR = 'media/clips/test/';
  // Days with no photo of their own (1966, 2012, 2022) borrow a small one from another year. A clip on such a day gets
  // a sharp tile of its own instead: one of the free tiles after the last day's in near-N.jpg. The main script reads
  // window.CLIP_SHARP when it sets up the screens, and it runs right after this file, so wall.json is read here at once.
  try {
    const NW0 = window.NEWS_WALL;
    const x = new XMLHttpRequest();
    x.open('GET', `${DIR}wall.json?t=${Date.now()}`, false);
    x.send();
    if (NW0 && x.status === 200) {
      const spec0 = JSON.parse(x.responseText);
      const cap = NW0.near.pages * NW0.near.cols * NW0.near.rows;
      let next = Math.max(-1, ...Object.values(NW0.near.days)) + 1;
      const sharp = {};
      for (const c of spec0.clips) {
        for (const day of c.days || []) {
          if (NW0.near.days[day] !== undefined || next >= cap) continue;
          const [y, m, d] = day.split('-').map(Number);
          NW0.near.days[day] = next;                 // so the clip's frames below go into that tile
          sharp[`${y}-${m}-${d}`] = next++;
        }
      }
      window.CLIP_SHARP = sharp;
    }
  } catch (e) { console.warn('cliptest: wall.json not read up front', e); }
  // Each strip is fetched and decoded once, off the main thread (createImageBitmap on the file's blob), and its frames
  // are cut from that one decoded picture, which costs next to nothing. Cutting them from an <img> decoded the whole
  // strip again for every frame, on the main thread: about 1.5 s a clip, a minute's freeze for the opening stop.
  const load = (src) => fetch(src)
    .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((b) => createImageBitmap(b))
    .catch((e) => { console.warn(`cliptest: ${src} did not load (${e.message || e})`); return null; });
  const cut = async (bmp, n) => {
    const w = bmp.width / n;
    const frames = await Promise.all(Array.from({ length: n }, (_, i) => createImageBitmap(bmp, i * w, 0, w, bmp.height)));
    bmp.close();                                   // the whole strip is no longer needed
    return frames;
  };
  const breathe = () => new Promise((r) => setTimeout(r, 0));   // let the page draw a frame between clips
  const hash = (s) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };

  const pageReady = new Promise((r) => (document.readyState === 'complete' ? r() : addEventListener('load', r)));
  Promise.all([fetch(DIR + 'wall.json', { cache: 'no-store' }).then((r) => r.json()), pageReady]).then(async ([spec]) => {
    const NW = window.NEWS_WALL, P = window.__opening && window.__opening.photos();
    if (!NW || !P) { console.warn('cliptest: no wall'); return; }
    const gl = P.gl;
    const fps = spec.fps || 8;
    const targets = [];
    for (const c of spec.clips) {
      const [near, far] = await Promise.all([load(DIR + c.near), load(DIR + c.far)]);
      const nf = near ? await cut(near, c.frames) : null, ff = far ? await cut(far, c.frames) : null;
      await breathe();
      for (const [sharp, layer, slot] of c.screens || []) {
        targets.push({ id: c.id, day: `${layer}-${slot}`, nf, ff, n: c.frames, offset: hash(`${c.id}${slot}`) % c.frames, sharp, layer, slot });
      }
      for (const day of c.days || []) {
        const [y, m, d] = day.split('-').map(Number);
        const sharp = NW.near.days[day];
        targets.push({
          id: c.id, day, nf, ff, n: c.frames, offset: hash(day) % c.frames,
          sharp: sharp === undefined ? -1 : sharp, layer: NW.years.indexOf(y), slot: (m - 1) * 31 + d - 1,
        });
      }
    }
    const NC = NW.near.cols, [NTW, NTH] = NW.near.tile, PER = NC * NW.near.rows;
    const [WTW, WTH] = NW.tile;
    let lastF = -1;
    window.CLIPTEST = {
      targets,
      frame(now) {
        const f = Math.floor(now * fps);
        if (f === lastF) return;
        lastF = f;
        let dn = false, dw = false;
        for (const t of targets) {
          const k = (f + t.offset) % t.n;
          if (t.nf && t.sharp >= 0) {
            const page = Math.floor(t.sharp / PER), cell = t.sharp % PER;
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, P.near);
            gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, (cell % NC) * NTW, Math.floor(cell / NC) * NTH, page, NTW, NTH, 1, gl.RGBA, gl.UNSIGNED_BYTE, t.nf[k]);
            dn = true;
          }
          if (t.ff && t.layer >= 0) {
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, P.wall);
            gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, (t.slot % NW.cols) * WTW, Math.floor(t.slot / NW.cols) * WTH, t.layer, WTW, WTH, 1, gl.RGBA, gl.UNSIGNED_BYTE, t.ff[k]);
            dw = true;
          }
        }
        if (dn) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, P.near); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
        if (dw) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, P.wall); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
      },
    };
    console.info(`cliptest: ${spec.clips.length} clips on ${targets.length} days`);
  }).catch((e) => console.warn('cliptest:', e));
})();
