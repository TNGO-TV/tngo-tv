# CP6-D-PUBLIC — Watch/library search and keyboard checkpoint

## Result and candidate

Started clean at `3e5bd7cc83dcadbf40c2bfc31a16f7496856571a` on `codex/tngo-public-experience`. Two reproduced public-library defects are fixed locally:

- PUB-02a: the card displayed `Carbon Hunter`, but searching that visible title failed for stored `Carbon_Hunter.mp4`. Match the cleaned title as well as existing raw-title/description text, and trim surrounding search whitespace.
- PUB-02b: loading a library deep link with malformed percent encoding such as `#%` threw `URI malformed` and unmounted the component. Invalid fragments are now ignored while the library remains usable.

Only `app/manufacturers/official-media-library.tsx` changes application behavior. Existing design, media labels, eligibility, backend contracts and shared styles/header are preserved. The commit containing this handoff is the tested checkpoint commit; source hashes are recorded in the validation JSON.

## Verification

Installed locked dependencies once with `npm run install:ci` (573 packages, Node 22.22.1); no copied node_modules or lockfile changes. `node scripts/cloud-verify.mjs` passed Site identity, type-check, lint, production build and the complete test suite. Exact test totals and source/log hashes are in `evidence/CP6-D-PUBLIC-validation.json`.

`scripts/acceptance/public-player.mjs` mounts the real official-library component in an isolated Vite harness. The API response is a clearly isolated catalogue fixture; playback uses the genuine checked-in Carbon Hunter MP4 and existing artwork. External requests are blocked. Before fixes, displayed-title search and fresh malformed-fragment loading failed. After fixes all 11 checks pass: library retry; displayed-title search; no-match clearing; section/pending state; forward/reverse modal Tab wrap; real MP4 play/pause/resume; keyboard containment after a simulated error; retry playback; Escape/trigger focus restoration; malformed-fragment recovery. No player focus change was needed.

Evidence: `evidence/CP6-D-PUBLIC-before.json`, `evidence/CP6-D-PUBLIC-after.json`, `evidence/CP6-D-PUBLIC-validation.json`. Reproduce with `TNGO_PLAYWRIGHT_MODULE` pointing to an installed Playwright module and `node scripts/acceptance/public-player.mjs /tmp/tngo-public-player.json`; Chromium/Linux libraries must be installed. The harness uses only loopback port 5197 and ignored `.sites-runtime/public-player`; it closes its server/browser on completion. No browser dependency was added to the application.

## Local versus live and boundaries

Fresh Sites metadata still reports active version 77. No deployment, provider change, production data write or message occurred. This is actual-component browser evidence, not full hydrated Watch-route, live Stream, physical device or provider acceptance. Seek/captions/fullscreen, portrait media, hosted noindex/sitemap and approved-content acceptance remain open. The previous CLI HTTP 403/error 1010 probe remains a limitation of that probe; no access changes were made.

Changed files: the component, regression script, this handoff, three evidence JSON files, the owned public coverage CSV and an additive checkpoint-register row. Central Command integrates the register row and application commit alongside other owners' work. No API/schema/migration, homepage document, shared auth/header/style or Site/DB/BUCKET contract changes. Academy and Studios source is unchanged.

## Exact next task

Continue Public Experience with one PUB-03 checkpoint: use the installed dependencies and current handoff to exercise hydrated public contact-form and player keyboard/text-resize behavior at phone widths, reuse unchanged CP2 geometry evidence, and fix only reproducible owned defects. Coordinate enquiry submission acceptance with Operations; do not send test enquiries or messages without authorization. Keep physical Safari/Chrome and live Stream acceptance explicit. Run focused checks and the full verifier for application changes, save evidence/handoff and a local commit, then stop for Central integration.
