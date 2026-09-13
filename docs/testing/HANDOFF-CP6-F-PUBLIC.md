# CP6-F-PUBLIC — remaining public player controls

## Result and source

Started clean at `4e965d31f4fe31b76113bb24609d2ab0a236dffd`, branch `codex/tngo-public-experience`. Confirmed and fixed:

- PUB-02c: homepage and official-library fullscreen buttons kept the accessible name “Enter fullscreen” after entering fullscreen. Both now observe the browser fullscreen-change event and present “Exit fullscreen” while their stage is fullscreen, returning to “Enter fullscreen” on exit.
- PUB-02d: reverse Tab from the first library playback control could focus a control outside the visible fullscreen stage. The modal keyboard boundary now uses the fullscreen element when present, retaining the original modal boundary otherwise.

Only `app/home-media-player.tsx` and `app/manufacturers/official-media-library.tsx` change application code. Existing design, media, API, publication gates, global layout/styles and auth are preserved. The commit containing this handoff is the checkpoint; evidence includes exact source hashes.

## Validation

`node scripts/cloud-verify.mjs` passed identity, type-check, lint, production build and all 265 tests. Existing locked dependencies reused; package lock and Site/DB/BUCKET declarations unchanged.

New `scripts/acceptance/public-controls.mjs`: 14 passing isolated Chromium checks using actual components, existing CSS, authentic Carbon Hunter MP4 and its existing VTT file. Keyboard seek changes actual media position; mute/unmute changes actual media state; Fullscreen API entry/exit succeeds; action names and library reverse-Tab boundary are correct. Homepage English WebVTT loads five cues in showing mode with an active cue at the tested time. Before fixes, both fullscreen labels and the library fullscreen focus check failed. Existing `scripts/acceptance/public-player.mjs` was rerun because its keyboard boundary changed: all 11 checks pass.

Evidence: `evidence/CP6-F-PUBLIC-before.json`, `evidence/CP6-F-PUBLIC-after.json`, `evidence/CP6-F-PUBLIC-regression.json`, `evidence/CP6-F-PUBLIC-validation.json`. Reproduce the new check with an installed Playwright module selected by `TNGO_PLAYWRIGHT_MODULE`, then `node scripts/acceptance/public-controls.mjs /tmp/tngo-public-controls.json`. Uses ignored `.sites-runtime/public-controls` and loopback port 5199; browser/server close afterward. No new dependency, provider call or production mutation.

## Caption finding and contract request

| Surface | Source-grounded finding | Next owner/action |
| --- | --- | --- |
| Homepage/featured Watch player | `app/home-media-player.tsx` renders a default English caption track when supplied. The existing homepage document has a captions path; Carbon Hunter uses `public/hardy/carbon-hunter.vtt`. Browser loading/cue activation passed. | Public Experience preserves it. Content owner must assess transcript accuracy/completeness; cue parsing is not editorial acceptance. No new captions authored. |
| Official-channel static library | `MediaItem` and the public official-media projection contain no explicit caption metadata; the library video renders no track elements. The known homepage VTT is not automatically available through this contract. | Operations and Central Command agree how approved caption assets/languages are represented and gated in `GET /api/v1/channels/[slug]/official-media`; Public Experience then renders the agreed data and accessible selection. Do not infer captions from filenames or attach the Hardy track to unrelated media. |
| Official-channel Stream playback | `GET /api/v1/official-channel-media/[itemId]/playback` returns kind and signed manifest URL, with no explicit caption list. No real manifest/provider caption inventory was inspected. | Operations verifies embedded/provider tracks and caption access lifetimes; Central decides a consistent public contract. This is not evidence that every Stream asset lacks embedded captions. |

No backend contract or schema changed. Caption support in the library remains open rather than being implied by the homepage cue result. Public delivery of any future caption asset must follow the corresponding media's publication/access gate; private import defaults remain.

## Integration and live boundary

Fresh Sites metadata still reports active version 77. No deployment, messages, billing/provider changes or production writes. Central Command integrates the two public component fixes and additive checkpoint row with earlier public commits. Changed files: two components, new probe, owned coverage CSV, register, this handoff and four evidence JSON files. No cross-owner implementation edits.

Browser results are isolated real-media/Fullscreen API evidence, not hosted route composition, real Stream acceptance, physical Safari/iOS native-fullscreen behavior, TV acceptance or caption accuracy. Preserve prior release/sitemap, policy/support and enquiry delivery gates.

## Exact next task

Continue Public Experience with one public homepage/Watch composition checkpoint: map existing publication-projection tests and inspect the actual rendered loading/empty/error/link states using isolated current fixtures. Reuse unchanged player/mobile evidence from CP6-D/E/F. Fix only confirmed owned presentation defects; changes to homepage persistence, shared navigation/styles or eligibility contracts belong to Operations/Central integration. Do not wait on caption/provider decisions to inspect independent public states. Run required checks for changes, save a bounded handoff and local commit, then stop.
