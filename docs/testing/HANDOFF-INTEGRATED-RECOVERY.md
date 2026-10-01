# Integrated Academy recovery build

The owner requested a properly integrated build rather than a patch handoff. Branch `codex/tngo-integrated-recovery` starts at Central's `3e3b09c13a634619876cfced4a48ac9674f06d93`, which contains deployed v90 source `013c1eef27e48c3768c71afb4261955ad1e81419` and its release receipt. Earlier planning/evidence work is preserved in commit `968bd81` on its original branch.

## Implementation

`app/academy/course-video.tsx` rejects absent, blank and non-string manifest values through its error/retry path. Previously a missing value could leave the player indefinitely preparing. Existing abort handling, access enforcement and provider selection remain. `scripts/acceptance/course-video-recovery.mjs` verifies the recovery behavior.

This is integrated source in the assigned workspace, not a temporary snapshot or patch-only delivery. Newer Odoo, policy, domain and media-provider work is retained. Dependencies and package-lock.json are unchanged from the release. No standalone patch file is included in this branch's handoff.

## Verification on this branch

- Node 22.22.1 on Linux.
- `node scripts/cloud-verify.mjs` passed Site identity, type-check, lint, production build and all 71 test files.
- Browser harness passed 12 cases at 390/1440 widths: malformed/denied response → visible retry → decoded local MP4. No page errors or horizontal overflow.
- Evidence: `evidence/INTEGRATED-RECOVERY/cloud-verify.log` and `browser.json`.
- Browser verification uses intercepted requests and the native-media branch; it does not establish hosted HLS, actual identity, payments or physical-device acceptance. Chromium required permitted escalated process execution.
- Existing Site metadata still reports active v90 at https://tngo.tv. No deployment or production-data changes were performed.

## Remaining work

Central can integrate the committed branch through normal Git review, then coordinate hosted signed-playback acceptance and publication. No manual patch transfer is needed. The other completion workstreams remain listed in FRESH-FINISH-TASKS.md. This build closes local integration/validation of AA-VIDEO-01; it does not declare the entire product launch-ready.
