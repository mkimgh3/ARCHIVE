# Plinko engine API (for scene authors)

Classic scripts sharing `window.AF`. Load order: `chat.js`, `story.js`, `core.js`, `render.js`, `stage.js`, then
`scenes/*.js`. Worked examples: `scenes/s0-test.js`. **`s0b`** is the chat hand-over → tokens → planned slots → words
written after the question (s1/s3 in miniature). Run `dev.html?s=s0b`.

## Conventions

- **World units.** The main board is **10 wide** and about 13.9 tall, centred at (0, 0) by default. **y points up.**
  Angles are radians, counter-clockwise positive. A flap with `a > 0` has its right end up (balls roll off left) and is
  drawn cyan → blue. `a < 0` is amber → red. Level is dim warm grey. Max tilt `AF.TILT` = 1.15.
- **Time.** `S.t` is scene seconds. Physics runs `phys.speed` (default 4.2) times faster internally. Set
  `S.phys.speed = 1.2` for slow motion in close-ups.
- **Screen.** CSS px, origin top-left (`R.W × R.H`). The camera is `{ x, y, span }`, where span is the world height on
  screen.
- **Determinism.** Use `S.rng()` / `S.rand(a, b)`, never `Math.random()`. Physics and planning are seeded and
  step-budgeted, so jumping to `t` gives the same world every time (needed for rewinds and `?s=…&t=…`).
- **Copy.** Every word comes from `AF.STORY`. Don't hard-code copy in scenes.

## Scene contract

```js
AF.scene({
  id: 's3', title: 'Inference', sec: 14,      // sec = how long the beat plays (index.html auto-advances)
  order: 3,                                   // optional; else the number in the id; AF.BEATS is sorted by it
  dev: false,                                 // true = dev only, kept out of AF.BEATS
  enter(S) { … },                             // build the world for t = 0 from scratch (don't rely on the previous scene)
  update(S, t, dt) { … },                     // optional, every step (before physics)
  under(S, R) { … },                          // optional, drawn before the boards (backgrounds, the chat picture)
  draw(S, R) { … },                           // optional, drawn last (overlays, labels, arms…)
});
```

Each step does: timers → anims → emitters → `update` → planner work → physics → boards → lines → camera. Draw order:
black → `under` → boards → lines → bodies (rain, then tokens) → `draw` → post. If `t` goes backwards the stage freezes
and fades. When `t` moves forward again it rebuilds with `enter()` and fast-forwards (capped at 30 ms per frame, shown
as a black fade until caught up). Everything a scene owns lives on `S`, and a fresh `S` is made on every enter.

## S: the scene state

| | |
|---|---|
| `S.t`, `S.dt`, `S.sec`, `S.id` | scene time, last step, duration, id |
| `S.rng()`, `S.rand(a=0, b=1)` | seeded random |
| `S.at(t, fn)` / `S.later(d, fn)` | run `fn(S)` at scene time `t` / `d` s from now; returns `{ cancel() }` |
| `S.anim(dur, fn(k), ease=io, done)` | `fn(k)` every step with k eased 0→1 (`fn(0)` runs now); `{ cancel() }` |
| `S.emit(rate, fn)` | call `fn()` `rate`/s (fractional ok, change `e.rate`, `e.stop()`) |
| `S.phys` | this scene's `AF.Phys` |
| `S.board(o)` | new `AF.Board` in `S.phys`, drawn and updated automatically |
| `S.line(o)` | new sentence `Line`, drawn and updated automatically |
| `S.token(o)` / `S.ball(o)` | `S.phys.token` / `S.phys.ball` |
| `S.rain({ board \| x1,x2,y, rate=60, r, vx=0.4, color })` | rain emitter (plain balls) |
| `S.tokenFromWord(line, i, o)` | word → token animation (below) |
| `S.cam` | `AF.Camera`: `set(target)`, `to(target, dur=1.6, ease)` |
| `S.chat` | the opening's chat picture and its word positions (below) |
| `S.post` / `S.postTo(o, dur, ease)` | post settings `{ amount, bloom, trail, scan, grain, vignette, fringe, soft, fade }` (fade 1 = black) |
| `S.toWorld(sx, sy)` / `S.toScreen(x, y)` | for the camera as it is now (valid in `enter`) |
| `S.drawTokens` | set false to draw bodies yourself |
| `S.R` | the renderer |

Easing: `AF.util.ease.{lin, in, out, io, sine, quart, expo, outBack, smooth}`.

## Camera

A target is `{ x, y, span }` or `{ x, y, w, h }`. With `w`/`h` the view shows **at least** `w` wide and `h` high,
recomputed when the window changes shape. This is the portrait-phone rule, so prefer it over a raw `span`.
`S.cam.to(target, dur, ease)` eases the zoom in log space and keeps the zoom's fixed point still. It returns
`{ done }`. `S.cam.fitWidth(w)` gives the span showing `w` across. `S.cam.set()` jumps (the afterglow is flushed). The
afterglow switches itself off during fast moves.

```js
S.cam.set({ x: 0, y: 0, w: 10.8, h: B.H + 0.6 });                     // whole board, phone or laptop
S.cam.to({ x: B.binX(9), y: B.bottom + 1.5, h: 4 }, 2.4, AF.util.ease.io);
```

## Boards

```js
const B = S.board({
  x: 0, y: 0,            // centre (or top: y of the top edge, or below: otherBoard, gap: 1.2)
  scale: 1,              // side boards in s5: 0.4 (everything scales, incl. B.tokenR / B.rainR)
  cols: 26, rows: 30,    // flap lattice (pitch DX = 10·scale/cols); ≈ 735 flaps
  slots: AF.STORY.SLOTS, // labels (any list, or a number for blank slots)
  hinged: true, tension: 0.5,   // flaps spring back to their rest angle; hits kick them
  field: AF.FIELD.level, // initial rest angles (snapped)
  title: '',             // VT323 caption above the board (e.g. 'WEB SEARCH')
});
```

**Edges** (world): `B.left right top bottom`, `B.fieldTop fieldBottom` (first/last flap row),
`B.slotTop slotBottom`, `B.spawnY` (a good release height), `B.W H DX DY hl fh`, `B.tokenR` (token radius for this
board), `B.rainR`, `B.nb` (slots), `B.bw` (slot width).
**Slots:** `B.binX(k)`, `B.binOf(x)`, `B.slotOf(word)` (index or -1), `B.slotRect(k)` → `{x, y, w, h, cx, cy}`,
`B.labels[k].t`, `B.counts[k]`, `B.landings` (`[{ b, k, t }]`), `B.light(k, 1.2)`, `B.glow[k]`.
`B.onLand = (body, k) => …` fires once when a body enters a slot (below the dividers' tops). Tokens stay and rest in
the slot. Rain balls vanish on the floor.
**Look:** `B.alpha`, `B.labelAlpha`, `B.frameAlpha`, `B.visible` (fade boards in and out with an anim).

### Endless field (`ext`)

`ext: 12` (in `AF.STORY.BOARD`) carries the flap lattice and a filler vocabulary (`AF.STORY.FILLER`) 12 world units
past each side, fading into the dark at the far end. There are no visible side walls; the physical walls move out to
the far ends. The core slots keep their indices `0..nb-1` and `B.binX`, `B.slotOf`, `B.onLand` only ever see them;
filler slots are in `B.extSlots` (`{ t, x, cx, glow, side, d }`) and their landings never reach `onLand`/`phys.onLand`.
Outer flaps are in `B.flaps` after the core ones (`f.ext = true`, `f.d` = distance past the side), so fields,
training and nudges apply to them too. `B.extAlpha` (0..1) fades the outer flaps and filler slots; `B.setExt(false)`
takes them out of the physics (e.g. to make room for the side boards in s5).

### Fields: rest angles

`AF.FIELD` functions are `(u, v) → angle`, with u, v board-local and **unscaled** (u −5..5, v up from the board centre).

- `level`, `untrained(seed, amp=0.08)`, `noise(seed, { amp=0.75, waves=14, lmin=2.4, lmax=7 })` (smooth gaussian-like)
- `trained` (= `noise(2023)`, the default trained look), `flow`, `groove`, `chan([u1, u2, …])` (streams, for s8)
- combinators: `blend(f, g, k)`, `add(f, g)`, `scale(f, s)`

```js
B.setField(AF.FIELD.trained, 4, ease);      // tween rest angles over 4 s (0 = now; { snap: true } also sets angles)
S.anim(20, (k) => B.blendField(AF.FIELD.trained, AF.FIELD.chan([-3, 0, 3]), k));   // custom blend (s8)
B.setField(AF.FIELD.trained, 0.6);          // the reset
B.lock(); B.release();                       // freeze current tilts as rest / back to the last field
B.setTension(t); B.setHinged(bool);
```

Flap colour comes from each flap's *current* angle `f.c.a`, so springing and hits show. Flaps: `B.flaps[i] =
{ c, lx, ly, u, v, row, col }`, where `c` is the physics collider `{ x, y, a, rest, w, hl, glow, … }`.

### Training (s2)

```js
B.train(AF.FIELD.trained, { rate: 0.06, noise: 0.015, finish: 14 });   // every hit nudges its flap's rest toward the field
S.rain({ board: B, rate: 200 });                                         // the hits come from the rain
B.trainProgress();                                                       // 0..1 (for a counter)
B.stopTraining();
```

`finish` (seconds) adds a slow global drift that grows toward the deadline, so the field has fully arrived by then
whatever the rain did. `kind: 0` means only rain teaches, `kind: 1` only tokens.

### Context (s6/s8)

`B.nudge = 0.02` makes each token hit leave its flap turned that much, the way the hit pushed it (`B.nudgeAll = true`
for rain too). `B.memory = 0.3` makes rests drift toward the current angles (per second), so displacements stick.

### Slots to a lower board (s4)

```js
const B2 = S.board({ below: B1, gap: 1.2 });
B1.openSlots(true);              // or openSlots(true, [3, 7]); floors vanish, landed bodies there fall
B2.drop(tok, k2);                // plan from where the token rests now
B1.setLabels(list, { stagger: 0.045 });   // split-flap relabel; B1.setLabel(k, 'word', delay)
```

## Bodies

- **Rain:** `S.phys.ball({ x, y, vx, vy, r, color })`, plain circles drawn as small dim warm dots (one path per colour).
- **Tokens:** `S.phys.token({ id, x, y, th, R = B.tokenR, pin, lit, alpha, scale, morph, tag })`. A lumpy rigid
  body: its id gives `AF.tokVec(id)` (8 values in −1..1, two decimals), and those bend its outline. Contacts use the
  outline's support vertex, so it rocks, rolls and tips off level flaps.

Body fields you may set: `pin` (frozen), `hide`, `alive=false` (remove), `stay`, `color`, `alpha`, `scale` (draw
only), `lit` (glow, number ok), `morph` (0 circle → 1 lumpy, draw only), `idAlpha`, `showId`, `idUpright`, `tag` (text
beside a small token), `ghost` (no ball–ball collisions), `gm` (gravity multiplier), `onLand(b, lander, k)`,
`onHit(b, c, vn)`. Read: `x y vx vy th w r kind (0 ball, 1 token) tok (id) vec shape landed ({ lander, k, t }) path`.
`S.phys.release(b, { vx, vy, w })` lets a pinned body go (no plan).

### Planned landings

```js
const job = B.plan({ kind: 1, tok: id, x, y, th, R: B.tokenR }, k);   // start planning now (background)
// … while the token is still turning into a ball …
job.release(tok);   // tok pinned until ready, then snapped to the plan's start and replayed exactly
// or in one go, from where a body is now:
B.drop(tok, k);     // k null/undefined = just let it fall (s1's untrained board)
```

The planner runs the same physics privately, a few rows at a time, with fresh randomness, keeps the run heading for
slot `k`, and records x, y, θ per step. Up to four tries, each leaning harder per bounce. If all fail, a fallback
gently steers the token under the last row. Measured: 110/110 exact landings with no fallback (80 in Node, 30 in the
browser with rain). Plans are usually ready in 0.1 s, at the 90th percentile in ≈ 0.5 s, and worst seen 1.7 s, at the
default `S.phys.planBudget = 2500` steps per frame. So **plan early** (when the morph starts) and release on arrival.
Planned falls take 1.5–4.7 s at speed 4.2. `job: { ready, failed, path, tries, finish() (block until ready),
released }`. A plan stays valid only while the flaps it went through keep the same rest angles (the replay ignores
later changes, so that's fine visually).

## Sentence line

```js
const L = S.line({ x: 0, y: B.top + 2.3, size: 0.5, maxW: 9.6, align: 'left', valign: 'top', lh: 1.45, moveDur: 0.8 });
L.set(AF.STORY.PROMPT, 'normal', { instant: true });   // BPE tokens: a leading space = space before; ',' '?' stick
const i = L.add('It', { style: 'lit', from: { x: B.binX(k), y: B.bottom + 1 } });   // fly in from the slot
L.add(AF.STORY.ANSWER, { hidden: true });   // reserve places (sentence order whatever order balls land)…
L.text(n0 + w, label).reveal(n0 + w, { from }); // …and reveal one
L.style(i, 'draft' | 'normal' | 'lit' | 'correct' | 'user' | 'dim' | 'prompt');
L.pos(i) → { x (centre), y (middle), w, h, baseline, left }   // live (animated) position; pos(i, true) = target
L.place(i, box, { hold: true }); L.settle({ stagger: 0.05 });  // start words elsewhere, then move them into the line
L.hl(i), L.hide(i), L.show(i), L.clear(from), L.snap(), L.count, L.top, L.bottom, L.alpha, L.fromChat (0..1)
```

Styles (`AF.STYLE`): normal `#eadfcd`, lit `#fff4e4` + glow, draft `#6d6a64`, correct `#93f2c9` + glow, user `#aab4c8`.
Words fade and rise in (`appearDur`, `rise`). Moves are eased (`moveDur`).

**Word → token:** `S.tokenFromWord(L, i, { id, R: B.tokenR, to: { x, y }, th, dur: 0.9, arc: 0.4, hideWord: true,
done: (tok) => job.release(tok) })`. The word shrinks into a circle on its own pixels, flies to `to` along an arc and
bends into its lumpy shape, and the word fades. You get back the token, pinned at `to`. For s1's "id, then vector"
beat, drive `tok.morph`, `tok.scale`, `tok.idAlpha` yourself and draw the numbers with `R.text`. Bump `k` sits at
body angle `tok.shape.phi(k) + tok.th`, and its value is `tok.vec[k]`.

## The chat hand-over (first plinko scene)

```js
under(S, R) { S.chat.draw(R, { alpha: 1, parts: { bg, greet, bubble, ask, reply, box } }); }   // parts = alphas
```

`S.chat.draw(R)` with no `parts` runs the opening's own `AF.chat.draw(ctx, AF.chat.SEC, { cursor: false })` at
`AF.chat.rectFor(W, H)`, so the picture is exactly where the opening leaves it. Set `S.post.amount = 0` on the first
frame (the raw picture) and ramp it to 1. `S.chat.tokens(AF.STORY.PROMPT)` gives each token's world box `{ text, id,
x (left), y (baseline), w, size, cx, cy }`, measured in the chat font for the current camera. `S.chat.words('ask' |
'reply' | 'greet')` gives the same for words. `S.chat.rect()`, `S.chat.toWorld(px, py)` and `S.chat.size(px)` are
also there. Pattern (see s0b): draw the chat in `under` with `ask: 0`, make a Line from the prompt, `L.place(i, box,
{ hold: true })` each word on its chat pixels, then set `L.fromChat = 1` (drawn in the chat's font and colour). Later,
`L.settle()`, fade the parts, and tween `L.fromChat` → 0 and `S.post.amount` → 1.

## Drawing extra things (`R`, in `under` / `draw`)

`R.ctx` (2D, CSS px transform), `R.W`, `R.H`, `R.dpr`, `R.ppu`, `R.X(x)`, `R.Y(y)`, `R.toScreen`, `R.toWorld`,
`R.inView(x, y, pad)`.
World primitives: `R.line(x1, y1, x2, y2, { color, width (world) | px, alpha })`, `R.path(pts, { close, fill, color,
width })`, `R.dot(x, y, r, { color, alpha })`, `R.rect(x, y, w, h, { fill, color })` (x, y = bottom-left),
`R.glow(x, y, r, { alpha, rgb: '255,214,160' })`.
Text: `R.text(s, x, y, { size (world), font: 'sans' | 'mono', weight, color, alpha, align, base: 'alphabetic' |
'middle', rot, sy, glow (0..1), fringe })` and `R.screenText(s, sx, sy, { size (px), … })`. Sans is the opening's
"Segoe UI"… stack at weight 300, mono is VT323 (each page loads VT323 from Google Fonts).
`R.measure(s, size, font)` gives the width in world units. `AF.measure(s, font, weight)` gives ems.
`R.flaps(items, { lw, alpha })` draws decorative flaps (`{ x, y, a, hl, glow }`) batched by colour. `R.token(body)`
draws a token-like object (`{ x, y, th, shape | R, morph, scale, alpha, lit, tok }`). Colours: `AF.tiltColor(a,
alpha)`, `AF.tiltRGB(a)`, `AF.COL` (text `#fff4e4`, soft `#eadfcd`, sub `#c4b7a4`, draft, green, user, level,
wall, rain), `AF.mixHex`.

## Keep it fast

- Measured (headless, software GL): 791 flaps + ~400 rain take about 2 ms of physics per frame. Drawing is batched:
  one stroke per colour bucket for flaps, one path per colour for rain. Aim for ≤ ~500 rain balls (`S.phys.maxBalls`
  caps at 1600).
- No `shadowBlur`, gradients or `ctx.filter` per object in loops. Bloom and glow come from the post pass. Text is
  fine in the hundreds of words.
- Flaps outside the view are culled. Boards you no longer need: `B.remove()`.
- Plan early. Keep `planBudget` (steps per frame) as is unless a beat needs many plans at once.
- Use `S.post.trail = 0` for dense rain if the afterglow smears too much.

## Minimal scene template

```js
(() => {
'use strict';
const AF = window.AF, U = AF.util, ST = AF.STORY;
AF.scene({
  id: 's9', title: 'Example', sec: 12,
  enter(S) {
    const B = (S.B = S.board({ field: AF.FIELD.trained }));
    S.cam.set({ x: 0, y: 1.2, w: 10.8, h: B.H + 3 });
    const L = (S.L = S.line({ x: 0, y: B.top + 1.6, size: 0.5, maxW: 9.6 }));
    L.set(ST.PROMPT, 'normal', { instant: true });
    const n0 = L.count; L.add(ST.ANSWER, { hidden: true, style: 'lit' });
    ST.PROMPT.forEach((p, i) => S.at(1 + i * 0.45, () => {
      const pos = L.pos(i), to = { x: U.clamp(pos.x, B.left + 0.4, B.right - 0.4), y: B.spawnY }, th = S.rand(0, U.TAU);
      const job = B.plan({ kind: 1, tok: p.id, x: to.x, y: to.y, th, R: B.tokenR }, B.slotOf(ST.ANSWER[i]));
      const tok = S.tokenFromWord(L, i, { R: B.tokenR, to, th, hideWord: false, done: (t) => job.release(t) });
      tok.wn = i;
    }));
    B.onLand = (b, k) => { if (b.wn !== undefined) L.text(n0 + b.wn, B.labels[k].t).reveal(n0 + b.wn, { from: { x: B.binX(k), y: B.bottom + 1 } }); };
  },
  draw(S, R) { R.screenText('VT323 caption', 16, 28, { font: 'mono', size: 18, color: AF.COL.sub }); },
});
})();
```

## Bridge and dev

- `AF.frame({ active, t, dt, time })`: index.html calls it every frame (`active` = id of the current plinko beat or
  null). It creates and owns `#pl` (fixed, full-window, `z-index` = `AF.stage.zIndex` (2), pointer-events none), hidden
  while `active` is null. Set `AF.stage.parent` / `AF.stage.zIndex` before the first call to change where it goes.
  Pass `sync: true` to catch up fully in one frame.
- `AF.BEATS`: `[{ id, title, sec, order, auto: true, plinko: true }]`, non-dev scenes sorted by `order`.
  `AF.SCENES` holds all of them, and `AF.sceneById(id)` finds one.
- `AF.stage`: `{ seed, go(id, t), render(), stats { stepMs, drawMs, frameMs, balls, tokens, flaps }, R, S, frozen,
  catching }`.
- `dev.html?s=s3&t=12&seed=2&hud=0&pause=1`: → / space / tap for the next scene, ← for the previous, `p` pauses, `r`
  restarts, `.` steps one frame, digits jump to `sN`. Scene files come from the server's directory listing (or a
  fixed list s0–s8).
  `window.AFdev = { go(id, t), step(n, dt), pause(), play(), state(), S() }`.
- WebGL2 missing or lost: the plain 2D canvas is shown instead (no bloom or scanlines, same picture otherwise).
- Headless checks: `node plinko/test/engine.test.cjs` (server on :8765 from ai-intro/after) and
  `node plinko/test/shots.cjs s3 0.5,4,9 phone,laptop` (screenshots at stepped times; `OUT=dir` sets the folder).
