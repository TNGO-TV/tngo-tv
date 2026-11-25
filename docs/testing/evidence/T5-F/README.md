# T5-F acceptance

The actual Watch `TvFocus` component and Watch focus CSS pass eight browser checks: initial focus; hidden/disabled exclusion; nearest directional focus; visible ring; native Enter activation; vertical zone isolation; text-input arrows retained; Back through history. See `tv-results.json` and `tests/browser/t5-tv-focus.mjs`.

Four independent SQLite/HTTP tests cover deterministic Discover and Following order, report → owner queue → removal, bidirectional blocks overriding follow/Flip/Bunker, and concurrent atomic posting reservations. The moderation test supports the existing queue and the extracted service in T5-B.

Full repository verification passed using the repository's identity/type-check/lint/build/test steps with extended process deadlines and test concurrency 8. No deployment, production data or provider call was made. See the PR for the exact full-suite counts. This run validates the base source plus this tests-only package; it does not claim other unmerged T5 branches are integrated.

After A–E are integrated, run `node scripts/acceptance/thread5-night.mjs all`. The manifest explicitly fails if a required package's tests are absent. It includes E's real FTS publication/privacy tests, C's crop invariants, D's resume/playback tests and A/B Social boundaries. Browser scripts use `TNGO_PLAYWRIGHT_MODULE` for a locally installed Playwright runtime; no system package installation is needed.

Design reference for the tested navigation: [Watch TV 82:13426](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=82-13426). This package changes no screen; the isolated geometry fixture is not an application design screenshot. Customer-facing 390/1440/1920 captures are supplied by T5-A/C/D/E.

Independent review strengthened the geometry fixture: a hidden first candidate makes initial visibility filtering observable, and a closer candidate in the other zone makes the vertical-zone guard necessary. Four SQLite boundary tests and eight browser checks pass. Removing directional focus, hidden-element filtering, or the vertical-zone filter independently fails the browser test. These are local counterfactual checks; exact-commit GitHub CI remains a separate merge requirement.

Final local rehearsal combined A–F in a separate, unpublished validation branch. `integration-results.json` records the exact source and boundaries. The complete focused manifest passes 191 tests with one optional skip (192 total); all 87 migrations preserve the historical data/schema with zero foreign-key violations. Final combined identity/type/lint/build pass. Browser checks cover all Social layouts, profile tabs and block actions, Flip Back/Escape/focus, Watch sections and Search tabs at 390/1440/1920. One cold-navigation timeout passed on immediate retry. Captures use intercepted empty APIs and do not claim a live account/provider journey.

| Combined surface | Figma | 390 | 1440 |
| --- | --- | --- | --- |
| Feed | [2:11 / 2:12](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=2-11) | [Phone](integrated-feed-390.png) | [Desktop](integrated-feed-1440.png) |
| Instructor profile | [20:2341 / 20:2451](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=20-2341) | [Phone](integrated-instructor-profile-390.png) | [Desktop](integrated-instructor-profile-1440.png) |
| Create Flare | [20:433 / 20:514](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=20-433) | [Phone](integrated-create-390.png) | [Desktop](integrated-create-1440.png) |
| Flip | [Feed 2:11](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=2-11) | [Phone](integrated-flip-390.png) | [Desktop](integrated-flip-1440.png) |
| Watch | [82:13101](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=82-13101) | [Phone](integrated-watch-390.png) | [Desktop](integrated-watch-1440.png) |
| Search | [Foundations 60:2 / Tab 60:28](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=60-28) | [Phone](integrated-search-390.png) | [Desktop](integrated-search-1440.png) |

The combined complete-suite attempt hit its forty-minute deadline. Subsequent recovery diagnostics expose a real E integration blocker: the owner exporter rejects the new virtual table with 422, so seven existing custody fixtures fail. Those failures also leak fixture runtimes before cleanup; known-failing local jobs were stopped, and a force-exit diagnostic reproduced all seven failures. No successful combined full-suite or exact-head CI claim is made.

Merge-resolution notes: retain A's profiles/pagination/block callback and B's warnings; keep C's modal/SVGs and E's /search link; retain A's Viewed by/history/fallback alongside D's swipe; combine 0140/0141/0142 journal entries in ascending order and keep one copy of the identical migration-order helpers. The real application camera remains blocked by T6's document policy; native camera/audio logic passes with fake local devices in an isolated fixture. Native Course Search also needs the T3 publish/unpublish hook. No recovery guard was weakened and no workflow, provider, production or backup-folder action was performed.
