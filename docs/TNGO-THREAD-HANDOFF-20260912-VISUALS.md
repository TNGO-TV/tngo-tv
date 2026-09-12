# TNGO destination visual refresh — Version 71 published

## Current state

Owner rejected the text/block-heavy public destination design and said Proceed with a photographic redesign. When asked about sports imagery, owner said Find something suitable.

Implementation is complete and validated. **Version 71 is published.** The user directly instructed “publish” after the previous approval block. Normal source push, version saving and deployment then succeeded.

- Version: `appgprj_6a8c3d1418188191a3467d4d3b44d2b5~appgver_1d9f9eefd3a08191ba1e3565869a77d7`.
- Deployment: `appgdep_6aa5b17ab51c8191969eb97575eb51a8`, succeeded `2026-09-12T20:09:55.234254+00:00`.
- Native URL: https://tngo-tv.zenas-capetown.chatgpt.site. Public domain remains https://tngotv.com.
- Environment revision 14; public access preserved.
- The user mentioned an age-gate-obscured preview and lettering in a photo but did not attach the referenced photo. No lettering fix or owner design acceptance is claimed; user subsequently explicitly authorized publication.

## Changes

- Creators: portrait Carbon Hunter film artwork leads the page and links to the existing homepage player; shorter copy, contribution rows, visual official-channel examples, invitation-controlled Studio links, concise rights/earnings/editorial terms.
- Shooting Sports: actual 2017 IPSC Rifle World Shoot action photograph leads the page; archive caption, photographer/source/license credit, no claim of TNGO coverage or affiliation. Reduced planned-programming copy, simplified contribution routes, attributed Grayboe brand photograph in the partnership section.
- Homepage: photographic Creators and Shooting Sports gateways replace text panels. Existing player, partner placements, official channels, Academy, editorial charter, embedding caveats and mission wording retained.
- Photo provenance: `docs/destination-image-provenance-20260912.md`. No generated imagery, private portraits, fictional events or media-label changes.
- DB, BUCKET, hosting identity, access, billing and live infrastructure preserved. Stripe remains test-only.

## Validation

- `node scripts/cloud-verify.mjs` passed identity, typecheck, lint (64 warnings, zero errors), production build and all 237 tests across 41 files. Final log `/tmp/tngo-visual-destinations-verify.log`.
- Local Chromium desktop/mobile: all three pages 200, no horizontal overflow, all images decoded, navigation/current-page state correct, Studio links reach sign-in with return paths, Get PRS Ready route works.
- Both destination pages at 200% text size: no overflow at 390, 768 or 1440px. Fixed wrapping of sports photo-credit caption discovered during that check.
- Creator artwork reaches existing Carbon Hunter player. No new playback or physical-device acceptance claim.
- Durable evidence `docs/evidence/20260912/visual-destinations/`: checks, enlarged-text/journey checks and opening screenshots. Full screenshots remain temporary in `/tmp/tngo-visual-destination-evidence/`.

## Exact release prepared

- Development source: `3d31c07fe8618f8a5509f252560b9850b2d03641`.
- Native release checkout: `/tmp/tngo-native-release`, source commit `6fd79f8777a4e552ff75d79965c38a46cc62b3b4` (pushed normally).
- Both source trees matched `246c4da887d6672cb0d2e713639037088995198d`. This handoff is a subsequent documentation-only checkpoint.
- Native checkout fetched and fast-forward check completed before committing; no reset or force push.
- Archive built successfully from validated matching source: `/tmp/tngo-visual-destinations-release.tar.gz`.
- SHA-256: `8f872bdafdb54d956fb767898c210b63b642dd39f574acd121874625d881fa59`.
- Publication completed from the prepared archive and exact native source SHA. Do not republish this unchanged milestone. Continue from owner corrections.
- Site: `appgprj_6a8c3d1418188191a3467d4d3b44d2b5`, https://tngotv.com.

No new task was created. Owner acceptance of the revised design remains outstanding.
