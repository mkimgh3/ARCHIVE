# living-ascii (vendored)

The strand + ASCII renderer behind the specimen viewer's **FLOW** and **ASCII**
views. Vendored from [yusen-dev/living-ascii](https://github.com/yusen-dev/living-ascii)
at commit `510bd64`, MIT licensed (see `LICENSE`).

A photograph is rebuilt as tens of thousands of swaying strands, each carrying
the colour of the patch it covered at rest. The ASCII layer reads every 5×7
cell's strand heading and draws one of 32 stroke glyphs turned to match, so
the characters turn with the clay surface beneath them. Every moving term
repeats a whole number of times per 12 s loop, so it never seams.

## Files

| File | Origin |
|---|---|
| `maps.js` | upstream, plus CORS-safe image loading (remote angles) |
| `field.js` | upstream, plus `length` and `ground` options and `dispose()` |
| `ascii.js`, `post.js` | upstream, plus `dispose()` |
| `font5x7.js` | upstream, unchanged |
| `engine.js` | new: embeddable driver (replaces upstream `main.js`, which owned the page and exported video) |

## Tuning for ceramics

Upstream defaults are tuned for grass, where long loose strands are the
point. On a vessel they smear the silhouette, so `CERAMIC_PRESET` in
`engine.js` uses shorter strands (`length 0.5`), less sway (`amp 0.65`) and a
lifted under-layer (`ground 0.9`) so the gaps between shorter strands don't
read as dark specks. The surface shimmers; the form holds.

## Use

```js
import { createLivingAscii, loadImage } from './engine.js';

const image = await loadImage(url);          // must be CORS-clean
const view = createLivingAscii(canvas, { image, width: 540, height: 720, mode: 'ascii' });
view.setMode('flow');                        // no rebuild
view.pause(); view.play();
view.dispose();                              // frees GPU memory and the WebGL context
```

`src/components/LivingAsciiView.tsx` wraps this for React (sizing, reduced
motion, pause control, fallback to the photograph when WebGL2 or CORS fails).
