# T5-F acceptance

The actual Watch `TvFocus` component and Watch focus CSS pass eight browser checks: initial focus; hidden/disabled exclusion; nearest directional focus; visible ring; native Enter activation; vertical zone isolation; text-input arrows retained; Back through history. See `tv-results.json` and `tests/browser/t5-tv-focus.mjs`.

Four independent SQLite/HTTP tests cover deterministic Discover and Following order, report → owner queue → removal, bidirectional blocks overriding follow/Flip/Bunker, and concurrent atomic posting reservations. The moderation test supports the existing queue and the extracted service in T5-B.

Full repository verification passed using the repository's identity/type-check/lint/build/test steps with extended process deadlines and test concurrency 8. No deployment, production data or provider call was made. See the PR for the exact full-suite counts. This run validates the base source plus this tests-only package; it does not claim other unmerged T5 branches are integrated.

After A–E are integrated, run `node scripts/acceptance/thread5-night.mjs all`. The manifest explicitly fails if a required package's tests are absent. It includes E's real FTS publication/privacy tests, C's crop invariants, D's resume/playback tests and A/B Social boundaries. Browser scripts use `TNGO_PLAYWRIGHT_MODULE` for a locally installed Playwright runtime; no system package installation is needed.

Design reference for the tested navigation: [Watch TV 82:13426](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=82-13426). This package changes no screen; the isolated geometry fixture is not an application design screenshot. Customer-facing 390/1440/1920 captures are supplied by T5-A/C/D/E.

Independent review strengthened the geometry fixture: a hidden first candidate makes initial visibility filtering observable, and a closer candidate in the other zone makes the vertical-zone guard necessary. Four SQLite boundary tests and eight browser checks pass. Removing directional focus, hidden-element filtering, or the vertical-zone filter independently fails the browser test. These are local counterfactual checks; exact-commit GitHub CI remains a separate merge requirement.
