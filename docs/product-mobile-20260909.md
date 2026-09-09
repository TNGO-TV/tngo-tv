# Product/mobile milestone — 9 September 2026

Receipt: TNGO-PRODUCT-MOBILE-20260909 received in the existing task. Continued from f13df33; no duplicate task or replacement site.

## Account step completed first

Verified production owner `user_3J6HradogCkN3olu3AaC47R4fTt`: designated email zenas.capetown@gmail.com, primary email verified, not banned or locked. Read the live existing active org_tngo owner membership before binding. Activated exact subject with staged matching live keys in environment revision 14. Version 56 deployed successfully as appgdep_6aa19a06ef108191b38a74fa04dcdca9.

Real production browser receipt: /sign-in 200; short-lived authorized Clerk ticket session complete; /api/account/access 200 with Platform owner; /api/studio/account-inventory and /api/academy-studio/session 200; Sign out returned /sign-in and account API 401. This verifies production session integration, not the owner's password or Google consent flow. Google remains restricted to owner test users. No account reset, billing activation or automatic publication.

## Defects and changes

| Journey/control | Reproduction/evidence | Change and acceptance |
| --- | --- | --- |
| Phone primary navigation | 390px header had 530px scrollable navigation; destinations off-screen | Explicit Menu/Close menu with expanded state; all primary destinations exposed in a vertical list; links close menu |
| Watch | Header targeted only the homepage feature | Durable /watch route with eligible channel selection, query-string channel reload, featured film, brands/Academy/home return links |
| Homepage playback retry | Source marks every play rejection failed and disables Play; initial browser reproduction was obstructed by pre-hydration age-gate timing, so no before-browser failure success is claimed | Retry loads the media again; visible mobile error explanation; after-test injected NotAllowedError then successfully played the actual MP4 |
| Phone Sound/Full | Source CSS hides final two controls without native fallback | Both controls retained at narrow widths, 44px minimum controls; real mute/unmute and Chromium fullscreen passed; native WebKit fallback provided but not device-tested |
| Brand playback failure | Error screen required closing and reopening | Retry film and retry library; fullscreen fallback and keyboard focus containment |
| Partial homepage channels | Exactly-four condition discarded any partial eligible response | Display all eligible returned channels; fixtures with 1 and 2 pass; 0 and 503 have distinct messages/recovery |
| Brands/course discovery | No search UI | Client search over supplied eligible/published entries, counts, no-result message and clear action; no publication logic weakened |
| Channel films | Grouped films without search/filter | Search titles/descriptions and filter actual sections, clear-filter recovery |
| Directory fetch failure | Uncaught fetch in layout/page | Keep header and show recoverable directory error; do not mislabel fetch failure as empty catalogue |

## Browser scope and receipts

Chromium headless on Linux, desktop emulation at 360, 390, 430, 768 and 1440 pixels. These are not physical iPhone/Android or Safari acceptance results. Local Watch navigation and no horizontal overflow passed at all five widths. Actual local Carbon Hunter MP4 played, paused, muted/unmuted, and entered/exited Chromium fullscreen. A single injected play rejection recovered via Retry. Brand search no-result/clear and unavailable Watch channel recovery passed. Academy rendered its actual empty local catalogue and Firearms 101 destination; no published course/trailer/checkout journey is claimed from an empty local database.

Fixtures: homepage partial/empty/error responses are labelled browser fixtures, not live-provider evidence. Sources are not fabricated production media. Original preview before screenshot and after screenshots/logs are under /tmp/tngo-product-evidence. Durable opt-in scripts: scripts/acceptance/product-mobile.mjs and product-partial-channels.mjs. Set TNGO_PLAYWRIGHT_MODULE to the existing isolated Playwright module. The local scripts require a running preview; tests must wait for hydration before clicking the age gate.

Remaining acceptance: public product release and live channel journeys, landscape/short-height and broader page/form checks, physical devices/keyboard behavior, constrained-network metrics, and real private Stream acceptance. Automated content classification remains unconnected. Human publication and test-only billing remain mandatory.

## Lessons

A saved version and provider-ready domain do not prove application login; verify the exact deployed session and sign-out. Navigation must expose reachable destinations at phone width. A rejected play promise is recoverable and must not permanently disable the action. Partial eligible data must not be discarded because a target marketing count was unmet. Reuse the browser receipt and separate fixture tests from published-content and real provider tests.
