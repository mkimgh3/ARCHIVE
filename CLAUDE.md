# Mark Kim Ceramic Archive

Single-page React 19 + Vite 6 + Tailwind 4 portfolio. Started in Google AI Studio,
deployed to GitHub Pages by `.github/workflows/deploy.yml` on every push to `main`.

Start every session by reading `docs/HANDOFF.md`. Before trying an approach, check
`docs/DEAD_ENDS.md`.

## Standing rules

1. **Judge by renders, not by "it compiles".** After any change that can affect what a
   visitor sees, run a capture round and look at the sheet before calling it done:
   `npm run capture -- --compare prev`. Open `captures/<round>/compare.png` (or
   `sheet.png` for a new view). Numbers (diff %, console errors) back up the pictures;
   they never replace them.
2. **A diff you didn't intend is a bug.** If the compare sheet shows change in a view
   you didn't mean to touch, explain it or fix it.
3. **Check both viewports.** Every view is captured at desktop 1440×900 and phone
   390×844. Phone is where this layout breaks first.
4. **Reproduce from the location line.** When Mark sends a screenshot or says
   "this looks wrong", find the view + viewport in the capture list (e.g.
   `specimen-firing · phone`), reproduce it with `--only <view>`, then change code.
   If the view isn't in the list, add it to `VIEWS` in `scripts/capture.cjs` first.
5. **Mark decides the look.** If something is technically right but looks wrong to
   him, it's wrong. Don't argue with his eye using metrics.
6. **Keep the memory current.** Before ending a session or when context runs low:
   update `docs/HANDOFF.md` (where work stopped, what's next). Record failed
   approaches in `docs/DEAD_ENDS.md` and non-obvious choices in `docs/DECISIONS.md`.
7. `npm run lint` (tsc) and `npm run build` must pass before committing.

## Commands

- `npm run dev`: dev server on :3000
- `npm run build` / `npm run lint`
- `npm run capture`: build, serve, screenshot all fixed views → `captures/<round>/`
  - `--compare prev|<round>`: before/after/diff sheet + `compare.json`
  - `--only <substr>`: subset of views · `--round <name>`: name it
  - `--offline`: stub remote (Unsplash) images with grey placeholders
  - `--url <url>`: capture a running server instead of building
- First run on a new machine: `npm install && npx playwright install chromium`

`captures/` is gitignored. Keep a round called `baseline` as the reference look.

## Project facts and traps

- `vite.config.ts` uses `base: './'` so the build works under the Pages sub-path.
  Don't change it to `/`.
- `DISABLE_HMR` in `vite.config.ts` is an AI Studio leftover; harmless locally.
- 38 of the specimen images are hotlinked from `images.unsplash.com`; only three
  are local files in `src/assets/images/`. Those Unsplash photos are stock placeholders,
  not Mark's work.
- The rolodex renders the specimen list three times for infinite scroll; it starts
  on the middle copy. Index math lives in `VerticalRolodex.tsx`.
- `@google/genai`, `express`, `dotenv` are in `package.json` but unused by `src/`.
