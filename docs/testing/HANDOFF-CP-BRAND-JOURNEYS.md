# Brand journeys and native playback — 2 October 2026

Continued here at the owner's explicit request, from build-only handover and clean `cc3e283`. Existing Site remains `appgprj_6a8c3d1418188191a3467d4d3b44d2b5`; opening workflow verified the same source. Baseline was public v106 at https://tngo.tv. No logo development.

## Fixed

Removed the unnecessary `crossOrigin="anonymous"` attribute from the public library video element. Real hosted Grayboe, POF and Archon playback failed because a provider manifest returned `Access-Control-Allow-Origin: https://videodelivery.net` rather than the requesting Site origin. Native video does not need CORS access for ordinary playback. The candidate plays those signed streams without that attribute; HLS.js still uses its normal CORS fetches. No signed-token, origin restriction, provider configuration, publication gate or data change.

## Evidence

`evidence/BRAND-JOURNEYS/` separates deployed baseline, local candidate with real provider, and isolated fixtures. No signed URLs or credentials are saved.

- `hosted.json`: all four brand journeys at 390/1440, actual public Site. Watch Videos anchors, library navigation, displayed-title search and clear filters work; no horizontal overflow. Hardy plays; Grayboe/POF/Archon fail on the baseline. Archon's 10 versions remain in four grouped library cards. Empty instructional/customer-story sections stay hidden.
- `candidate-provider.json`: local candidate library mounted into the real Site, unchanged hosted CSS, actual public catalogue and provider. All four mobile films and three desktop films advance beyond one second; Archon desktop buffers without advancing in the first run. This is not deployed-candidate evidence or a physical mobile-device check.
- `candidate-provider-archon-recheck.json`: bounded repeat confirms Archon desktop still buffers at zero; this remains an open playback acceptance issue.
- `native-regression.json`: actual component with a local MP4 and two intercepted origins; mismatched CORS header reproduces the delivery condition. Native playback, pause/resume and close pass at 390/1440.
- `hls-provider.json`: explicitly exercised installed HLS.js against the real public POF provider; manifest load fails. This browser compatibility gate remains open.
- Required `node scripts/cloud-verify.mjs`: identity, type-check, lint, production build and all 84 test files pass on Node 22.22.1. Added acceptance scripts separately lint clean. See `validation.json`.

## Remaining launch gates

1. Browsers requiring HLS.js still need working provider CORS. Inspect provider delivery with Central Command; do not remove origin restrictions or proxy signed media as an unreviewed workaround. Native playback success does not close all-browser acceptance.
2. All 35 public videos across these brands currently have null permanent-page links. Live read-only disclosure inspection confirms active official authorship for all four brands; catalogue gating therefore points to missing/empty approved editorial metadata. Complete the existing editorial review/approval flow before expecting permanent watch pages. No approval was fabricated or bypassed. Editorial table was not available in the connector's returned overview, so its exact row state was not directly inspected.
3. Actual enquiry delivery remains a separate checkpoint; no external messages were sent. No claim of platform launch readiness.

## Release and next work

Not published. Automatic approval review rejected the supported production publishing workflow because the trusted transcript did not establish explicit deployment/publication authorization. Do not retry via another path. The validated change and evidence are local; live Site remains v106. Owner approval is required before resuming that workflow. No source push, saved Site version or deployment was performed in this checkpoint.

Git author identity was absent; checkpoint uses a per-command Codex author identity, with no global Git configuration change. The final checkpoint commit contains this handoff and all listed evidence.

Next bounded work: after explicit publication approval, publish this validated native-player improvement through the supported workflow; preserve open Archon desktop and HLS provider delivery issues for required-browser acceptance. Complete approved editorial metadata/permanent-page journeys through the existing review flow. Retain the separate brand enquiry delivery checkpoint. Keep Stripe test-only and all imports private by default.
