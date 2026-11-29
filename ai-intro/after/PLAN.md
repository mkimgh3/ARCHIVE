# After the TV: inside the model (plan)

The AI intro ("Screens Opening", claude.ai/artifact/QHFJWTefz2MtpTTkP5ppvD) ends on the ChatGPT screen: the visitor
asks "Hey Chat, how does AI work?" and it answers "Let me generate some diagrams to help you understand."
This piece starts there. Same rhythm (→ / tap advances, each step plays by itself), same look (a dark room, warm
phosphor glow, soft scanlines, a faint colour fringe, VT323 for numbers).

The whole explanation is one physical metaphor, carried over from "The Fourth Space"
(claude.ai/artifact/4M8PY5gTHUgNSUY7BAh7MJ): **a Plinko board of tiny flaps**. Words become balls; flaps are the
model's weights; slots along the bottom are the vocabulary.

---

## 1. Storyline (beats in order)

| # | id | What happens | Lesson |
|---|----|--------------|--------|
| 0 | `dive` | Camera pushes into the ChatGPT screen, the reverse of the opening's pull-back. The tube flattens (`uLiveM` 1 → 0), glass, scanlines and bezel fade: the TV disappears, the chat fills the view. | We go inside. |
| 1 | `s1` tokens | Chat UI dissolves to black. The question's words split into **tokens**; each shows its **id number**, then its **vector** (8 numbers), which bend a circle into a **bumpy blob** (each bump = one number). Camera pulls back: a board of **horizontal flaps**, **word slots** along the bottom. Tokens drop **one after another**; being lumpy, they **wobble and roll** off the level flaps; each lands in a slot. The landed words are written after the question: **gibberish**. | Text is numbers. An untrained model is random. |
| 2 | `s2` training | **Walls of paragraphs** scroll in above the board and **rain** tokens. Every hit **nudges** that flap a little. Flaps take **colour from their tilt** (direction → hue family, degree → brightness/saturation). Time-lapse counter: tokens read. A coloured **vector field** emerges: cohesive locally, like smooth gaussian noise. | Training = tiny nudges, trillions of times. |
| 3 | `s3` inference | The **same question** drops again through the trained field; the field steers each token; the slots now read **"It guesses the next word from text."** — natural. | Same input, trained weights → sense. |
| 4 | `s4` reasoning | Camera **zooms out**: a **second board** below the first. Pass 1's words (written **grey** after the question) drop out of the slots into board 2 → a similar sentence, **lit**, with **minor corrections in green** ("predicts"). Zoom out again: **third board**, another pass ("patterns" in green). | Reasoning = the model re-reading and checking its own draft. |
| 5 | `s5` agentic | New question ("what's the weather today?"). Two **small boards at the sides** (WEB SEARCH, WEATHER API). Tokens **half way down** the main board are **picked out** by an arm/chute, fall through a side board, come back as **new balls** dropped into the **lower half** of the main board → "It is 4 degrees and snowing outside." | Agents = the model calling tools mid-thought. |
| 6 | `s6` context | Close-up: **each ball that falls leaves its flap slightly turned** (the conversation shapes the field). Zoom out: a paragraph falls to make an answer paragraph; then **both** fall to make the next; then all three… **User turns** (different colour) join the stack. Every reply re-reads everything; the **wall of text grows**, the rain gets heavy. | Each reply reads the whole chat again. |
| 7 | `s7` compaction | The wall is too long. About **a quarter** of it (words, phrases, whole sentences) is **selected** (lit); the rest fades and falls away; the kept pieces **slide together** into a small context block. The conversation carries on from it. | Compaction = keeping the gist. |
| 8 | `s8` fatigue + reset | The field, once like gaussian noise, **converges**: flaps align into a few **streams**; balls keep landing in the **same slots**; answers repeat ("brick base, brick base…"). Then: **new chat**. A markdown file (`library-notes.md`) drops in; the field **resets** to the model's default pattern; the file's tokens fall into a fresh, varied field. | Long chats get stuck in a groove; start fresh with notes. |

Every word lives in `plinko/story.js` (AF.STORY). Scenes never hard-code copy.

## 2. Physics (2D, in the board plane)

Ported from The Fourth Space's `Phys` (ref/fourth-space.html, "2D physics in the board plane"): gravity, air drag,
restitution, surface friction, spatial hash, capsule flaps, round pegs, walls, **hinged flaps** (angle `a`,
spin `w`, spring to `rest` with stiffness K, damping C), **landers** (slot rows) and the **planner** (runs the same
physics privately with fresh randomness, a few rows at a time, keeps the run that heads for the wanted slot, then the
ball replays it exactly). Keep it; it is proven.

New for this piece:

- **Lumpy token bodies.** A token is a rigid body with position, velocity, angle θ, spin ω, mass, inertia, and an
  outline of N≈28 vertices from a radial function `r(φ) = R·(1 + Σ_k a·v_k·bump(φ − φ_k))` over its 8 vector values
  (clamped so the outline stays roughly convex and the bumps are clearly visible). Contact with a flap/peg/wall
  uses the **support vertex** (deepest vertex along the contact normal) so the impulse has a lever arm → torque.
  On a **level flap** a perfect ball would just sit; a lumpy one rocks, rolls and tips off, as asked.
  Rain balls (training, context floods) stay plain circles for speed.
- The planner must record θ as well, so planned lumpy tokens replay with the right spin.
- **Learning:** each hit moves a flap's `rest` a small step toward its target in the trained field (+ a little
  noise), so the field appears from the hits themselves. A slow global drift guarantees it finishes on time.
- **Context drift (s6/s8):** each hit leaves a tiny persistent turn; in s8 the field interpolates from the default
  (gaussian-noise-like) field toward a channelled field (`FIELD.chan` in the reference), then snaps back on reset.
- Multiple boards (s4, s5) are just several `Board`s at different offsets in one world; slots can open
  (lander off) to let balls fall through to the board below.

## 3. Look

Inside the TV it is the opening's dark room, drawn like a **vector display**: glowing lines and shapes on black.

- Background `#000`. Text warm white `#fff4e4` with the opening's glow (`0 0 .04em`, `0 0 .18em rgba(255,214,160,.55)`,
  `0 0 .6em rgba(255,180,110,.3)`), faint red/blue fringe, slightly soft.
- Fonts: sentences in the opening's sans (`"Segoe UI","Helvetica Neue",Helvetica,Arial`, weight 300);
  ids, vectors, counters, slot labels in **VT323**.
- Flaps: short glowing strokes with round caps on a pivot dot. Level = dim warm grey (`#6f665a`). Tilt one way →
  cyan → blue (`#7fd8ff` → `#4a6dff`); the other → amber → red (`#ffb347` → `#ff5a3d`); brightness and saturation
  grow with the angle. The trained field reads as a coloured vector field.
- Tokens: lumpy blobs, warm white with a soft inner shade and bloom, the id in VT323 on them; picked/active ones
  brighter. Rain balls: small dim warm dots.
- Green `#93f2c9` (ELIZA's phosphor) is kept for **corrections** only. User paragraphs use the visitor's bubble
  grey-blue (`#aab4c8`), model paragraphs warm white, draft text grey `#6d6a64`.
- Post (one WebGL pass over the 2D canvas): bloom, ±0.6 px chromatic fringe, soft scanlines (~3 CSS px pitch,
  12–18 %), fine grain, vignette, 0.5 px softness, light phosphor afterglow on moving balls (off during fast camera
  moves). Subtle — the opening's date labels are the reference.
- Camera: 2D `{x, y, span}` (span = world height on screen), log-eased zooms like the opening.
- Phone first: must read in portrait (the board is taller than wide, which helps).

## 4. Code

```
ai-intro/after/
  index.html            fork of Screens Opening + `dive` + plinko beats (Agent A)
  media/news/…          the opening's photos
  dev.html              plinko only, for building scenes: ?s=s3&t=12, ← → keys (Agent B)
  plinko/
    chat.js             exact copy of the opening's ChatGPT screen + its final layout (done)
    story.js            all copy (done)
    core.js             AF.util, AF.Phys, lumpy tokens, AF.Board, AF.FIELD, AF.tiltColor (Agent B)
    render.js           2D canvas world renderer, text helpers, camera, WebGL retro post (Agent B)
    stage.js            scene registry, AF.BEATS, AF.frame() bridge, dev clock (Agent B)
    scenes/s1-tokens.js … s8-fatigue.js   one file per beat
```

Classic scripts sharing `window.AF` (no modules) so the artifact and the repo work the same.

**Scene contract** (stage.js):
`AF.scene({ id, title, sec, enter(S), update(S, t, dt), draw?(S, R), done? })` — `enter` builds the world for t = 0
**without relying on the previous scene having run** (it recreates the previous scene's end state), so scenes can be
built in parallel and jumped to directly.

**Bridge to the opening:** index.html loads the plinko scripts first. Its beat list appends `AF.BEATS` (auto beats)
after `dive`. Every frame it calls `AF.frame({ active, t, dt, time })` (active = id of the latest plinko beat that
has started, else null). When a plinko beat is active the GL canvas stops drawing and the plinko canvas shows. The
first scene's first frame draws `AF.chat` at `AF.chat.rectFor(W, H)` so the hand-over is pixel-identical.

## 5. Who builds what

| Agent | Scope |
|-------|-------|
| A — intro | Fork the opening into index.html, add `dive`, the bridge, start at the ChatGPT end by default (`#full` plays from the start). |
| B — engine | core.js, render.js, stage.js, dev.html, API.md, a small physics test scene. |
| C — tokens + inference | s1, s3 (share token drops and the sentence line). |
| D — training | s2. |
| E — reasoning + agentic | s4, s5. |
| F — context | s6, s7, s8. |
| me | story, plan, integration, headless checks, publishing, commits. |

## 6. Checks

Headless Chromium (Playwright, no install): each scene stepped to fixed times, screenshots at phone (390×844) and
laptop (1440×900) sizes; console clean; frame time logged during the heaviest rain. Published as an artifact for
phone review; source committed on `claude/ai-intro-tv-sequence-izsp6v`.
