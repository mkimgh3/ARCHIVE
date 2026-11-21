# Decisions

Short records of non-obvious choices. Newest first.

## D1: Visual review by screenshot rounds (2026-11-21)
- **Context:** Changes were checked by "it builds". Layout bugs only show on screen,
  and mostly on phone.
- **Decision:** Every visible change gets a capture round (`npm run capture -- --compare prev`)
  at desktop and phone sizes. The before/after/diff sheet is the review.
- **Details:** Playwright with reduced motion and animations disabled, each view on a
  fresh page load, so a round with no changes diffs at 0%. A pixel counts as changed
  when any channel differs by more than 16/255. Diffing happens in a browser canvas,
  so the only added dependency is Playwright.
- **Pinned:** `playwright` 1.63.0 (exact) to match the browser build in the cloud
  environment.
