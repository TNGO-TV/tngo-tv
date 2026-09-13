# CP6-E-PUBLIC — public contact/player mobile checkpoint

## Result and source

Started clean at `f0a9b7dc21aa4ca4cf01ee53e0f92b929ffebe3b` on `codex/tngo-public-experience`. PUB-03a was reproduced: the contact consent checkbox accepted keyboard Space and changed its checked value, but checked and unchecked screenshots were identical because a broad input style applied `appearance: none`. Restored native appearance with a dark accent and light control color scheme specifically on `.brandContactConsent input`. The visible tick is now present. No form processing, consent wording, API or data behavior changes.

Only `app/manufacturers/official-media-library.css` changes application styling (three declarations). Other application source, shared global CSS/header/layout, Site/DB/BUCKET and package lock are unchanged. The commit containing this handoff is the checkpoint; validation evidence records source hashes.

## Checks and evidence

`scripts/acceptance/public-mobile.mjs` mounts the actual public library and contact components with the existing global and owned styles in an isolated Vite harness. It intercepts catalogue and enquiry requests and blocks external requests; no enquiry reaches a server, no mailbox is contacted, and no production data changes. One error and one success response are browser fixtures only.

All 21 checks pass after the fix (one failure before): keyboard checkbox value and visible-state change; logical Tab sequence excluding the honeypot; native required-field validation; error announcement with retained values; simulated retry receipt and form reset; contact/player width at 360px and 390px with normal and doubled computed text/line sizes; reverse-Tab focus visibility and reachable retry controls across those four scenarios. The genuine repository MP4 is reused. Screenshots of the enlarged form/player and checked/unchecked control are in `evidence/CP6-E-PUBLIC/`; the checked control was visually inspected.

Text scaling sets computed font sizes and pixel line heights to twice their baseline. It is an isolated layout stress check, not physical mobile Safari/Chrome acceptance, actual browser text-only zoom, a screen-reader audit or complete accessibility certification. Existing CP2 page geometry and CP6-D player evidence remain unchanged and are reused with their recorded limitations.

`node scripts/cloud-verify.mjs` passed identity, type-check, lint, production build and the complete test suite. Exact totals/hashes are in `evidence/CP6-E-PUBLIC-validation.json`; raw browser findings are in `evidence/CP6-E-PUBLIC-before.json` and `evidence/CP6-E-PUBLIC-after.json`. Existing locked dependencies were reused.

Reproduce with an installed Playwright module selected via `TNGO_PLAYWRIGHT_MODULE`, then `node scripts/acceptance/public-mobile.mjs /tmp/tngo-public-mobile.json`. Requires Chromium/Linux libraries; no new package dependency was introduced. Uses isolated loopback port 5198 and ignored `.sites-runtime/public-mobile`, closing browser/server on completion.

## Integration and remaining acceptance

Fresh Sites metadata reports active version 77. No release, provider change, real enquiry, or message occurred. Central Command integrates this CSS fix and additive checkpoint-register row alongside the earlier public search/deep-link fix. Changed files are the CSS, browser probe, owned route CSV, register, handoff, three evidence JSON files and four screenshots. No cross-owner API/schema or shared contract change is requested.

Physical mobile browser/text settings, real contact processing/delivery, approved policy/support content, live Stream/captions/seek/fullscreen, and full hosted route composition remain open. Operations owns enquiry processing/delivery; Public Experience owns form presentation. A successful intercepted receipt does not establish delivery. Preserve the earlier public release/sitemap and CLI HTTP 403 limitations.

## Exact next task

Continue Public Experience with a bounded remaining-player-controls checkpoint: reuse the installed dependencies and CP6-D/E evidence, exercise local seek/mute/fullscreen controls with the authentic repository clip, inspect caption availability and its existing public data contract, and fix only confirmed owned defects. Report any required caption/provider contract to Central Command and Operations instead of changing their backend. Keep real Stream and physical device checks explicit. Run focused checks and the full verifier for application changes, save a handoff/local commit, then stop for Central integration.
