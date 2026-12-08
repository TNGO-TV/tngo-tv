# App checkpoint — Brands design and content cleanup

> Historical record. Figma was retired on 6 Dec 2026 (see docs/handoff/decisions.md). Every Figma instruction, frame reference or Figma check in this file is void.

Branch: `codex/app`, based on `claude/integrate-lanes-20261009` at `f9db394`.
Owner defaults read from that commit. No website deployment, production change, or workflow edit/dispatch.

## First screen approval

[Brands phone frame](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=57-2)
is editable, 390×844, on `11 App`. It uses the existing G mark, Plus Jakarta Sans,
TNGO color variables, a full-width 16:9 neutral slot, arrows, and a progress line.
The frame represents the centered carousel state; curved swipe motion remains to implement after approval.
No new screen implementation or next screen has been started.

`brands-phone.png` is the Figma screenshot, not a running native app screenshot.

[Media dimensions](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=57-27)
contains plain neutral frames sized 1920×1080, 1080×1920, 1080×1350,
2560×1440, and 1080×1920. Labels contain dimensions only. All reference slots
are inside their parent frame. The App page was empty before this work; it
now has only these two top-level frames. No other thread's Figma work was changed.

## Code changes

- Removed the bundled synthetic video, captions, invented accounts/courses/lessons,
  and the entire offline catalogue/player. The app can no longer switch to those screens.
- Removed developer setup instructions and testing/payment disclaimers from app UI.
  Provider setup stays in `mobile/README.md`. Test Clerk keys and Stripe test-only boundaries remain.
- Pinned mobile development and EAS profiles to Node 22.23.4 without changing workflows.
- Added Metro's watch folder for the existing shared anonymous analytics policy;
  export previously failed because that module was outside Metro's project root.

## Media gaps

`media-readiness.json` records the read-only test-site responses. POF USA,
Hardy Rifles, Archon Firearms, and Grayboe Rifle Stocks all return empty Films,
Stories and Flares from the mobile API. No signed Mux film or Story is exposed
there, so no still time has been invented or chosen. All four lack a verified
2560×1440 film still and 1080×1920 Story still in this checkpoint.
Hardy exposes one portrait static MP4 in the website API; it is not signed Mux
and does not meet the app playback contract. Existing hero photos were not substituted.
The owner-approved logo-on-dark fallback can be used when the Brands screen is implemented.

## Verification

Node 22.23.4 was downloaded from nodejs.org and checked against its published SHA-256.
A clean `mobile/npm ci`, `npm run typecheck`, all six transport tests, and
`npm run export` passed. Android and iOS Hermes bundles were generated; the asset
manifest contains no bundled video. These are JavaScript exports, not signed APK/IPA builds.
Two removed tests exercised only the deleted invented course/session implementation.

Repository-wide verification passed Site identity, TypeScript, lint and the production
build. The test step reached its 600-second limit after 2,115 passing tests, without
an assertion failure. Continued from `tests/merchandise-refund-operations.test.mjs`
through the remaining 109 test files with four workers. That batch found one regression:
1,134 passed, one failed and five were skipped (1,140 tests including nested tests).
the existing mobile contract requires `extra.dataMode: "test-site"`. Restored that
configuration marker (it cannot enable the removed offline mode), reran all six
tests in `tests/mobile-app-contract.test.mjs` successfully, and rebuilt both native
bundles successfully. The original single-run `cloud-verify` command timed out;
it is not recorded as a clean full-run pass.

## Pending acceptance

- Owner approval of the first Brands Figma frame, then its app implementation and screenshot.
- Remaining Home, channel, Academy, News, Watch and Account screen checkpoints.
- Real Clerk sign-in and signed Mux playback acceptance on an installed app.
- EAS project linkage and credential setup listed in `mobile/README.md`, plus explicit Android build approval.
- No emulator or Maestro is installed in this cloud environment; no native screen screenshot or APK is claimed.

GitHub's existing verify workflow runs on push and pull request. The checkpoint commit uses
`[skip ci]` to honor the owner's prohibition on running workflows; this does not count as CI passing.
See [GitHub's documented skip behavior](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/skip-workflow-runs).
