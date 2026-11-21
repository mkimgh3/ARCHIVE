# Handoff

_Update at the end of every session. Newest state at the top; keep it short._

## 2026-11-21: review tooling set up

**Done**
- `scripts/capture.cjs` + `npm run capture`: 8 fixed views × desktop/phone, contact
  sheet, before/after/diff sheet. Verified: a no-change round diffs at 0/16; hiding
  the year tag shows up as 4/16 changed with the tags in magenta.
- Repo memory: `CLAUDE.md` (standing rules), this file, `DEAD_ENDS.md`, `DECISIONS.md`.
- `baseline` round captured locally (not committed). Re-run on your machine with
  real network: `npm run capture -- --round baseline`.

**Seen in the baseline renders, not yet fixed** (need Mark's call)
1. Phone home: the header (MARK KIM / 01 / 08) sits on the previous card's dark
   caption strip, and that card's subtitle peeks above it. View: `home · phone`.
2. Phone specimen modal: the thumbnail strip runs to the left screen edge with no
   gutter, unlike the rest of the modal. View: `specimen · phone`.
3. Most specimen images are Unsplash hotlinks (stock photos). If Unsplash is slow
   or a photo is pulled, cards go blank. Replace with Mark's own photos in
   `src/assets/images/`.

**Next**
- Deep links (`#specimen=003&tab=firing`) so any view Mark screenshots can be
  opened directly, and the capture script can jump straight to it.
- Add capture views for: filtered grid, zoomed image, exhibitions tab.
