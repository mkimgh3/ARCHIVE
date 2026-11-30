# Wall of TVs: moving pictures from local ComfyUI (plan)

Goal: every screen on the "Inside the Screen" wall (ai-intro/after, one screen a day, 1960 → today) shows a short
moving loop instead of a still. Accuracy doesn't matter; it has to look like real footage of its era.

## 0. How it runs locally

- **ComfyUI** on your machine at `http://127.0.0.1:8188`. No connector needed: Claude Code (desktop or terminal, in
  the ARCHIVE repo) drives it through ComfyUI's own HTTP API with a small script.
- `tools/comfy_batch.py` (to write):
  - reads `media/clips/jobs.json`, one line per clip: id, mode (`t2v` / `i2v`), prompt, input image, seed, frames
  - sends each job to `POST /prompt`, using a workflow saved from ComfyUI with **Save (API)**, with the fields filled in
  - waits on `/history/<id>` and saves the result to `media/clips/raw/<id>.mp4`
  - can be stopped and restarted: it skips clips that already exist, so it can run overnight
- `ffmpeg` for trimming, looping, grading and downscaling. Python with Pillow for the contact sheets and atlases.

**First thing tomorrow (5 min):**
- `nvidia-smi`: GPU and VRAM. This decides the model.
- Which video models are already in `ComfyUI/models`.
- Windows or Mac. On a Mac, video models are very slow, so a PC with an NVIDIA card is the target.

## 1. Model choice (check what's current; these are the known-good families)

| VRAM | Model | Use |
|------|-------|-----|
| 24 GB+ | Wan 2.x image-to-video 14B (fp8) | best realism, the stop screens |
| 12–16 GB | Wan 2.x TI2V 5B, or LTX-Video | the bulk library, ~minutes per clip |
| < 12 GB | LTX-Video distilled, or the 5B with offloading | slower, but works |

Settings to start: 480p (e.g. 640×480 for 4:3), 33–49 frames at 16 fps (2–3 s), fixed seeds so reruns match.

## 2. Test (the first hour)

Four clips, timed:
1. i2v from a 2017 still: the hurricane satellite photo (subtle motion: clouds turning).
2. i2v from a 2017 still: the crowd / protest photo (people moving, flags).
3. t2v: "1969 black-and-white TV newsreel, wide shot, crowd at a rocket launch, kinescope grain".
4. t2v: "1985 local TV news, VHS tape, anchor at a desk with a weather map behind".

Then: shrink to 192×144 and 64×48, put them on a few wall screens, record 10 s of the wall flying past.
**Decision point:** does it read as real at wall size? How many minutes per clip? That sets the batch size.

Why this should work: the wall shows clips at 192×144 at most, mostly 64×48. At that size AI glitches (hands, text,
faces melting) are invisible. Prompt for wide and medium shots, no on-screen text, no close-up faces.

## 3. Loops that don't jump

- **i2v:** use first + last frame conditioning (Wan FLF2V) with the same image as both: the clip starts and ends on
  the same frame, so it loops cleanly.
- **t2v:** trim to the calmest 1.5–2 s and crossfade the tail into the head (ffmpeg `xfade`), or play it
  forwards then backwards for slow scenes (clouds, crowds).
- A channel flick (a few frames of static) between loops hides any jump that's left, and looks right on a TV.

## 4. A library, not 24,000 clips

Far screens are 64×48 and fly past, so a **pool of clips per era**, reused with variation, is enough:

- **Eras (style words in the prompt):**
  - 1960–66: black-and-white kinescope
  - 1967–76: faded 16 mm colour newsreel
  - 1977–89: Betacam / VHS broadcast
  - 1990–99: SD broadcast and camcorder
  - 2000–09: DV / early digital
  - 2010–16: YouTube HD
  - 2017–now: phone video, vertical clips from TikTok and Instagram, pillarboxed
- **Scene types, ~20:** anchor desk, press conference, street crowd / protest, sport (football, baseball, Olympics),
  weather map, rocket launch, concert / music video, sitcom living room, movie scene, car advert, game show, storm
  or flood, parliament, war footage (wide, non-graphic), product launch, talk show, kids' cartoon, stock ticker,
  memes and viral clips (2010+).
- 7 eras × ~20 scenes × 2 seeds ≈ **280 clips**. At a few minutes each that is one overnight batch.
- **Variation per screen:**
  - shown mirrored or not
  - a different crop
  - starts at a different point in the loop
  - a slight colour shift
  - nobody sees the same clip twice in a row
- **Real days on top:** where a day has a real photo (2017, 2026), i2v from that photo instead of a pool clip.
- **Stop screens and the ~300 days around them:** made one by one, with prompts written for the date (Claude
  drafts them from Wikipedia's year pages, the #1 song that week, and the #1 film that weekend).

## 5. Packing for the wall (WebGL can't play GIFs)

- Each clip becomes 16 frames, laid out as a strip.
- **Far screens:** 64×48 × 16 frames, so a strip is 1024×48 px. One 4096×4096 texture holds about 340 clips: the
  whole far library in one file.
- **Near screens:** 192×144 × 16 frames, so a strip is 3072×144 px, about 28 clips per 4096² texture. These load
  only when the camera nears a stop.
- Index: `NEWS_WALL.clips` maps each day to a clip id plus its variation (mirror, crop, frame offset, tint).
- Shader: `frame = floor(time × 8 fps + hash(day)) mod 16`. Pick the clip's cell, apply the variation, then the
  usual tube, scanlines and black-and-white for old sets.
- Extend the existing `tools/news_photos.py pack` (on your machine, not in the repo) rather than starting a new
  packer.
- Keep 4096² as the limit so it works on phones.

## 6. Review loop

- After each batch, a contact sheet (one frame per clip, grouped by era) plus a 10 s recording of the wall.
- Re-roll the clips that look fake, by seed. Change the prompt only if a whole scene type looks fake.
- Then commit the source and the packed files on the TV-sequence branch, and publish for phone review.

## 7. Speed-ups (biggest first; measure each one in the test)

1. **Fast sampling:** use a step-distilled LoRA (Wan Lightning / lightx2v) or the distilled LTX. That is 4–8 steps
   instead of 20–40, about 4–8× faster. The small loss in quality doesn't show at 192 px.
2. **Make only what the wall shows:**
   - 17–25 frames instead of 49–81: the wall plays 16 frames.
   - The smallest size the model handles well: ~480×352 for the library, 640×480 for the stop screens.
3. **One generation, many screens:**
   - Cut one longer clip into 3–4 separate loops.
   - Crop one wide shot (a crowd, a stadium) into 4 different screens.
   - Mirror and tint.
   - Together, about 70 generations instead of 280.
4. **Runtime tweaks:** fp8 weights, SageAttention, TeaCache or torch.compile. Each gives about 1.3–2×.
5. **More GPUs:** the batch script splits `jobs.json` so 2–3 office workstations (or a rented cloud GPU) each take a
   share.
6. **Never wait:**
   - Stop screens are generated first.
   - Until the library is done, the far screens use shader-only motion on the stills.
   - Packer and wall code get written while the batch runs.

With 1–3, the library is a 1–3 hour run instead of overnight (to confirm in the test).

## Order of work

1. Setup check and the 4-clip test: about 1 hour, ends at a go / no-go.
2. `comfy_batch.py`, the prompt list for the era × scene pool, start the overnight batch.
3. Packer and shader change, using placeholder clips while the batch runs.
4. Review, re-roll, pack, publish.
5. Stop screens and their neighbours, one by one.
