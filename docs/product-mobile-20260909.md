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

## Public acceptance addendum

Version 58 succeeded using environment 14. Final public run (no CSS injection or catalogue mocks) passed 30 layout checks: Home, Watch, Brands, Academy and Firearms 101 at 360×740, 390×844, 430×932, 768×1024, 844×390 and 1440×900. No page-wide horizontal overflow. A prior Version 57 run exposed homepage min-content overflow; targeted section/grid corrections were tested first as isolated candidate styles, then rechecked on deployed Version 58.

Actual Hardy film selected: Hybrid walk through off the shelf. Search, section filters, play/pause, mute/unmute, fullscreen, close, brand search/selection and back/reload passed. Anonymous account and Studio APIs returned 401. Public Academy has zero course cards: no fabricated course-detail/purchase acceptance. One approved-owner browser action opened mobile Course Studio Courses; a private technical draft was created through its authenticated API. Screenshot inspection additionally exposed the Studio horizontal navigation strip, now replaced by an explicit Studio menu in the follow-up source.

One Chromium network-emulation sample: 150ms latency, 200,000 bytes/s download; Watch DOM navigation 5,943ms, click-to-playing 894ms. This is a single emulation observation, not capacity, rebuffering or physical-device certification. Mobile brand form rejected missing/invalid input; no enquiry was submitted. Real on-screen keyboards, Safari/WebKit fullscreen fallback and physical device behavior remain unverified.

Private provider attempt: a real private draft and reservation were created, but Stream did not return a validated direct-upload address. No media bytes, encode, human review, attachment or entitled private playback succeeded. Preserve reservation academy_upload_821c01a9-7df3-47d4-a989-b0e7ba7820eb and inspect the provider account before attempting recovery. The final correction adds actionable 503 and an idempotency regression; 227 tests pass. It does not claim a diagnosed credential failure or live automated content classification.


## Final release receipt

Version **59**, environment **14**, deployment `appgdep_6aa1a0dc557c8191bc44de95fbb8270b` succeeded. Native source `0db6bedc6ec02f4024a73d56545ee7a850b01389`, development `45c19ff`. Full final verifier passed 227 tests, typecheck, lint and build. Final public owner test opened Studio menu → Courses at 390px, captured the corrected form, then signed out and received 401. The actual Hardy film search/filter/play/pause/mute/fullscreen sequence passed again with larger control labels. Screenshots inspected after this deployment: `final-studio-courses-phone.png` and `live-film-phone.png` under `/tmp/tngo-product-evidence`. The broader 30-page/viewport matrix passed on Version 58 immediately before this scoped menu/label correction.

Evidence logs: `final-live-results.log`, `v59-owner-results.log`, `v59-film-results.log`, `network-form-results.log`, `media-results.log`. Reusable public tests are checked in; temporary provider-session scripts contain no embedded secret values and the fresh production key file was removed. Existing local preview returned 200. No physical-device or automated classifier acceptance is claimed.
