# CP6-V-PUBLIC — Repeated full-framework player focus

Started clean at `09e785f` on `codex/tngo-public-experience`. This bounded checkpoint follows Q–U and belongs to its local commit. No deployment, production writes, provider actions or application changes.

## Completed

Investigated the remaining CP6-I focus-return observation through actual Watch HTTP/RSC routing and hydration, using the real repository Carbon Hunter MP4 in an isolated catalogue fixture. At 1440/390px, six cycles per width exercised Escape, Close TNGO player and Back to films twice each. One cycle per width included a synthetic media error and real MP4 retry. Checked focus inside the opened modal, restoration to the exact original trigger, removal of video and restoration of body scrolling.

All **38 checks passed**, with no browser page errors. **Nine of twelve immediate checks** after the modal disappeared saw focus not yet returned; **all twelve** restored the correct film trigger within the 1,500ms bounded wait. The application explicitly schedules return with requestAnimationFrame. Current transient behavior is consistent with the old immediate-assertion failure, but does not prove its historical cause. Preserve CP6-I's original first-run failure and passing repeat; do not rewrite them as an unqualified pass. No product fix is indicated by this run.

## Evidence and reproducibility

- `evidence/CP6-V-PUBLIC-framework.json`: all 38 observations, including immediate focus results and the bounded eventual check.
- `evidence/CP6-V-PUBLIC-validation.json`: source/media hashes, counts, interpretation and limits.
- `scripts/acceptance/player-focus-framework.mjs`: new repeatable full-framework acceptance harness using the existing isolated framework support.

Run `TNGO_PLAYWRIGHT_MODULE=/tmp/tngo-browser-acceptance/node_modules/playwright/index.mjs node scripts/acceptance/player-focus-framework.mjs /tmp/CP6-V.json`, or select another installed Playwright module. Browser/server close after execution. Catalogue is intercepted, API responses stubbed, Cloudflare env empty and external browser requests blocked. No film/enquiry record is published or submitted. An unused harness variable was removed after the passing run; behavior is unchanged and ESLint now passes without warnings.

Application source and lockfile are unchanged, so the full application verifier was not rerun. CP6-N's 288-test result remains historical public-source evidence, not newly claimed combined or deployed validation. Fresh Site metadata says active/latest version 79; it does not establish a deployed-source mapping.

## Remaining work and next checkpoint

The repeated local close/retry focus path is accepted within this environment. Hosted Worker behavior, real Stream, physical Safari/iOS/TV/remote input and fullscreen focus remain separate acceptance gates. Parent/root errors, caption contract/content accuracy, optional shared homepage navigation, approved help/policy/support content and actual enquiry receipt also remain open; their owners are unchanged.

Next bounded Public Experience checkpoint: full-framework public enquiry form keyboard/validation and success/error interaction with **intercepted local submission only**. Reuse consent CSS/mobile evidence, keep Operations' API/consent contract unchanged, send no real enquiry, preserve all provider/physical-device boundaries, and save a separate handoff/commit. Central retains integration/release authority.

Changed files: new player-focus harness, checkpoint register, owned route CSV, two evidence JSON reports and this handoff. No app/API/schema/auth/global layout/hosting/dependency/migration changes.
