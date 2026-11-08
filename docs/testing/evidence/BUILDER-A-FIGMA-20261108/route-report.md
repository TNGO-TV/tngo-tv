# Builder A route report — 8 Nov 2026

**INCOMPLETE. No page has been certified at 0 geometry / 0 pixels at all three widths in this run.**

Branch: `claude/run3-figma`. Base: `3075a8779a3c293e06292fc6b8bcba817b3aed04` (`claude/integrate-lanes-20261009`). The owner adopted [the supplied Builder A brief](../../../handoff/owner-builder-a-2026-11-08.md) as instructions.

Frame inventory: 99 remaining routes, 297 frame references, exactly one at 390 / 1440 / 1920 for every route. This inventory was already present in the base. This checkpoint records the explicit owner approval on 43 previously null mappings, removes stale approval-pending status on 23 mappings, and makes Studio Dark explicit for six existing dark Studio mappings. It also replaces the remaining `/manufacturers` service-worker navigation entry with `/brands`.

## Measured homepage result

The unchanged checker used fresh connected Figma exports from session `ba28441a-3fd3-4c87-9233-fcc2c755c0cc`, natural 1× PNGs, threshold 0 and `includeAA: false`. Both system Chromium 154 and pinned Playwright Chromium 141 returned the same result. Geometry, image dimensions, and the wordmark asset bytes match. Text and fractional shape-edge pixel differences remain. Baseline and native footer-text changes reduced the pixel differences from 14,238 / 28,816 / 30,187 to 13,264 / 28,124 / 29,396. Those homepage changes remain uncommitted; they are not a qualified page checkpoint.

[Measured output and source-file hashes](homepage-check.json). Local visual artifacts remain in `artifacts/figma-check/_/{390,1440,1920}`. The source SHA in the checker is the base; the recorded file hashes identify the measured working tree. No passing result is inferred from visual similarity.

## Acceptance prerequisites

- The unchanged `validatePage` rejects brackets in routes. Twenty map entries still contain route parameters. Concrete URLs backed by actual records are needed for those comparisons.
- A read-only HTTP audit of the compiled app using the same empty migrated local D1 state found 36 sign-in redirects. The unchanged checker starts a fresh browser without authenticated storage, and its generated local configuration contains no hosted variables. It cannot reach those protected designs in this state. Real authenticated verification state and matching local data are needed; access guards were retained.
- `/academy/teach/onboarding` redirects to `/academy/teach/onboarding/account`. Its destination also needs a concrete approved comparison mapping.
- The remaining 98 routes have not received a pixel comparison in this run. HTTP 200 or an approval reference is not a visual pass. Academy H5P implementation remains assigned to Builder B.

[Route prerequisite audit](route-prerequisites.json). The HTTP audit is separate from a Figma checker run; it does not produce geometry or pixel scores.

## Retired routes

All nine retired routes have no page-map entry and no frames. Read-only local requests returned:

| Route | HTTP status | Frame count |
| --- | ---: | ---: |
| `/creators/example` | 404 | 0 |
| `/manufacturers` | 404 | 0 |
| `/manufacturers/[slug]` | 404 | 0 |
| `/manufacturers/[slug]/library` | 404 | 0 |
| `/manufacturers/hardy-rifles` | 404 | 0 |
| `/studio/hardy` | 404 | 0 |
| `/studio/academy-layout` | 404 | 0 |
| `/studio/migration` | 404 | 0 |
| `/studio/schema/direct-stream` | 404 | 0 |

[Retirement evidence](retired-routes.json). Imports of retained shared styles/components under the old directory are filesystem paths, not public route links. The `/api/studio/schema/direct-stream` endpoint is a separate API path and was not part of the listed page removals.

## Every remaining route

Each device cell contains `frame ID · geometry / pixels`. `NR` means not run and has no score. A dash in the SHA column means no qualifying page implementation was pushed in this run. All frames use file `OuJqkqHVlyF6IQvoGm5vuC`.

| Route | 390 | 1440 | 1920 | Page SHA | State |
| --- | --- | --- | --- | --- | --- |
| `/` | `78:560` · 0 / 13,264 | `77:457` · 0 / 28,124 | `75:4246` · 0 / 29,396 | — | FAIL · pixels remain |
| `/academy` | `360:2988` · NR | `360:3104` · NR | `360:3313` · NR | — | NR |
| `/academy/advanced-skills` | `155:22563` · NR | `155:6625` · NR | `155:27731` · NR | — | NR |
| `/academy/certificates/[certificateId]` | `360:3523` · NR | `360:3577` · NR | `360:3616` · NR | — | NR · parameterized route |
| `/academy/courses/[slug]` | `184:13592` · NR | `132:3930` · NR | `153:14378` · NR | — | NR · parameterized route |
| `/academy/courses/[slug]/preview/[lessonId]` | `360:3656` · NR | `360:3728` · NR | `360:3785` · NR | — | NR · parameterized route |
| `/academy/firearms-101` | `155:21427` · NR | `155:5405` · NR | `155:26187` · NR | — | NR |
| `/academy/gunsmith` | `155:21995` · NR | `155:6015` · NR | `155:26959` · NR | — | NR |
| `/academy/learn/[courseId]` | `134:4337` · NR | `134:4179` · NR | `156:10277` · NR | — | NR · parameterized route |
| `/academy/library` | `182:13083` · NR | `182:12831` · NR | `182:13350` · NR | — | NR · sign-in redirect |
| `/academy/purchase/[courseId]` | `183:13073` · NR | `183:12799` · NR | `183:13377` · NR | — | NR · parameterized route |
| `/academy/skills-and-training` | `155:21711` · NR | `155:5710` · NR | `155:26573` · NR | — | NR |
| `/academy/sport-shooting` | `155:22279` · NR | `155:6320` · NR | `155:27345` · NR | — | NR |
| `/academy/teach` | `360:3843` · NR | `360:3917` · NR | `360:3990` · NR | — | NR |
| `/academy/teach/onboarding` | `360:4064` · NR | `360:4126` · NR | `360:4173` · NR | — | NR · onboarding redirect |
| `/academy/teach/onboarding/[step]` | `360:4221` · NR | `360:4291` · NR | `360:4346` · NR | — | NR · parameterized route |
| `/academy/upcoming/[slug]` | `360:4402` · NR | `360:4501` · NR | `360:4639` · NR | — | NR · parameterized route |
| `/account` | `193:650` · NR | `82:13878` · NR | `82:14020` · NR | — | NR |
| `/account/advertising` | `229:1753` · NR | `229:1823` · NR | `229:1877` · NR | — | NR |
| `/account/billing` | `360:4778` · NR | `360:4839` · NR | `360:4885` · NR | — | NR · sign-in redirect |
| `/account/bookings` | `229:1575` · NR | `229:1645` · NR | `229:1699` · NR | — | NR |
| `/account/community` | `360:4932` · NR | `360:4997` · NR | `360:5047` · NR | — | NR |
| `/account/invoices` | `229:1931` · NR | `229:2001` · NR | `229:2055` · NR | — | NR |
| `/account/orders` | `229:2916` · NR | `229:2917` · NR | `229:2918` · NR | — | NR |
| `/account/settings` | `193:873` · NR | `193:769` · NR | `193:977` · NR | — | NR |
| `/account/templates` | `360:5098` · NR | `360:5164` · NR | `360:5215` · NR | — | NR · sign-in redirect |
| `/activate` | `355:160` · NR | `355:219` · NR | `355:263` · NR | — | NR |
| `/advertise` | `228:339` · NR | `228:352` · NR | `228:368` · NR | — | NR |
| `/brand-access` | `356:258` · NR | `356:319` · NR | `356:365` · NR | — | NR |
| `/brand-channel-guide` | `356:566` · NR | `356:641` · NR | `356:715` · NR | — | NR |
| `/brand-studio` | `360:5267` · NR | `360:5360` · NR | `360:5452` · NR | — | NR · sign-in redirect |
| `/brands` | `54:53` · NR | `54:2` · NR | `54:99` · NR | — | NR |
| `/brands/[slug]` | `55:306` · NR | `55:14` · NR | `55:554` · NR | — | NR · parameterized route |
| `/brands/[slug]/library` | `356:790` · NR | `356:871` · NR | `356:979` · NR | — | NR · parameterized route |
| `/business-studio` | `360:5545` · NR | `360:5625` · NR | `360:5704` · NR | — | NR · sign-in redirect |
| `/businesses/[slug]` | `55:492` · NR | `55:233` · NR | `55:773` · NR | — | NR · parameterized route |
| `/calendar` | `100:19060` · NR | `100:18788` · NR | `100:19239` · NR | — | NR |
| `/calendar/[id]` | `100:19156` · NR | `100:18952` · NR | `100:19403` · NR | — | NR · parameterized route |
| `/channel-access` | `356:412` · NR | `356:473` · NR | `356:519` · NR | — | NR |
| `/channel-studio` | `360:5784` · NR | `360:5867` · NR | `360:5949` · NR | — | NR · sign-in redirect |
| `/channel-studio/settlements` | `242:1629` · NR | `242:1701` · NR | `242:1757` · NR | — | NR · sign-in redirect |
| `/course-studio` | `360:6032` · NR | `360:6132` · NR | `360:6217` · NR | — | NR · sign-in redirect |
| `/course-studio/bookings` | `229:2110` · NR | `229:2195` · NR | `229:2264` · NR | — | NR · sign-in redirect |
| `/creator-studio` | `360:6303` · NR | `360:6380` · NR | `360:6456` · NR | — | NR · sign-in redirect |
| `/creators` | `191:587` · NR | `191:159` · NR | `191:1038` · NR | — | NR |
| `/creators/[slug]` | `55:430` · NR | `55:160` · NR | `55:700` · NR | — | NR · parameterized route |
| `/creators/onboarding` | `356:1088` · NR | `356:1169` · NR | `356:1235` · NR | — | NR |
| `/creators/sign-up` | `191:684` · NR | `191:242` · NR | `191:1121` · NR | — | NR |
| `/enquire` | `356:1302` · NR | `356:1373` · NR | `356:1429` · NR | — | NR |
| `/install` | `356:1486` · NR | `356:1551` · NR | `356:1601` · NR | — | NR |
| `/instructors/[slug]` | `356:1652` · NR | `356:1736` · NR | `356:1859` · NR | — | NR · parameterized route |
| `/instructors/book` | `229:1397` · NR | `229:1467` · NR | `229:1521` · NR | — | NR |
| `/invite` | `356:1983` · NR | `356:2045` · NR | `356:2092` · NR | — | NR |
| `/invite/accept` | `360:1529` · NR | `360:1594` · NR | `360:1644` · NR | — | NR |
| `/legal` | `228:159` · NR | `228:175` · NR | `228:191` · NR | — | NR |
| `/legal/[policy]` | `360:1695` · NR | `360:1754` · NR | `360:1798` · NR | — | NR · parameterized route |
| `/news` | `50:146` · NR | `50:97` · NR | `75:4779` · NR | — | NR |
| `/news/[slug]` | `360:1843` · NR | `360:1915` · NR | `360:2000` · NR | — | NR · parameterized route |
| `/search` | `228:225` · NR | `228:233` · NR | `228:241` · NR | — | NR |
| `/shooting-sports` | `228:384` · NR | `228:397` · NR | `228:413` · NR | — | NR |
| `/shop` | `229:2901` · NR | `229:2902` · NR | `229:2903` · NR | — | NR |
| `/shop/[product]` | `229:2904` · NR | `229:2905` · NR | `229:2906` · NR | — | NR · parameterized route |
| `/shop/cart` | `229:2907` · NR | `229:2908` · NR | `229:2909` · NR | — | NR |
| `/shop/orders` | `229:2910` · NR | `229:2911` · NR | `229:2912` · NR | — | NR |
| `/shop/orders/[orderId]` | `229:2913` · NR | `229:2914` · NR | `229:2915` · NR | — | NR · parameterized route |
| `/sign-in` | `193:273` · NR | `82:14072` · NR | `82:14188` · NR | — | NR |
| `/sign-up` | `193:463` · NR | `193:411` · NR | `193:530` · NR | — | NR |
| `/social/[[...path]]` | `360:2086` · NR | `360:2167` · NR | `360:2261` · NR | — | NR · parameterized route |
| `/studio` | `360:6533` · NR | `360:6614` · NR | `360:6680` · NR | — | NR · sign-in redirect |
| `/studio/academy` | `360:6747` · NR | `360:6805` · NR | `360:6848` · NR | — | NR · sign-in redirect |
| `/studio/accounts` | `360:6892` · NR | `360:6953` · NR | `360:6999` · NR | — | NR · sign-in redirect |
| `/studio/advertising` | `229:2333` · NR | `229:2418` · NR | `229:2487` · NR | — | NR · sign-in redirect |
| `/studio/brand-access` | `360:7046` · NR | `360:7138` · NR | `360:7215` · NR | — | NR · sign-in redirect |
| `/studio/brands` | `360:7293` · NR | `360:7366` · NR | `360:7424` · NR | — | NR · sign-in redirect |
| `/studio/brands/capacity` | `360:7483` · NR | `360:7558` · NR | `360:7618` · NR | — | NR · sign-in redirect |
| `/studio/broadcasts` | `360:7679` · NR | `360:7777` · NR | `360:7860` · NR | — | NR · sign-in redirect |
| `/studio/calendar` | `361:5620` · NR | `361:5697` · NR | `361:5759` · NR | — | NR · sign-in redirect |
| `/studio/channel-access` | `361:5822` · NR | `361:5914` · NR | `361:5991` · NR | — | NR · sign-in redirect |
| `/studio/commerce` | `361:6069` · NR | `361:6140` · NR | `361:6196` · NR | — | NR · sign-in redirect |
| `/studio/community-verification` | `361:6253` · NR | `361:6328` · NR | `361:6388` · NR | — | NR · sign-in redirect |
| `/studio/enquiries` | `229:2734` · NR | `229:2800` · NR | `229:2850` · NR | — | NR · sign-in redirect |
| `/studio/feedback` | `361:6449` · NR | `361:6519` · NR | `361:6574` · NR | — | NR · sign-in redirect |
| `/studio/homepage` | `361:6630` · NR | `361:6729` · NR | `361:6827` · NR | — | NR · sign-in redirect |
| `/studio/intake` | `361:6926` · NR | `361:7023` · NR | `361:7119` · NR | — | NR · sign-in redirect |
| `/studio/invitations` | `361:7216` · NR | `361:7288` · NR | `361:7345` · NR | — | NR · sign-in redirect |
| `/studio/leads` | `361:7403` · NR | `361:7461` · NR | `361:7504` · NR | — | NR · sign-in redirect |
| `/studio/media-review` | `361:7548` · NR | `361:7641` · NR | `361:7719` · NR | — | NR · sign-in redirect |
| `/studio/merchandise` | `230:1502` · NR | `230:1596` · NR | `230:1675` · NR | — | NR · sign-in redirect |
| `/studio/news` | `362:6798` · NR | `362:6861` · NR | `362:6909` · NR | — | NR · sign-in redirect |
| `/studio/partners` | `362:6958` · NR | `362:7055` · NR | `362:7151` · NR | — | NR · sign-in redirect |
| `/studio/processing` | `362:7248` · NR | `362:7319` · NR | `362:7375` · NR | — | NR · sign-in redirect |
| `/studio/settlements` | `229:2556` · NR | `229:2626` · NR | `229:2680` · NR | — | NR · sign-in redirect |
| `/studio/social-moderation` | `362:7432` · NR | `362:7502` · NR | `362:7557` · NR | — | NR · sign-in redirect |
| `/studio/templates` | `362:7613` · NR | `362:7677` · NR | `362:7726` · NR | — | NR · sign-in redirect |
| `/tv` | `360:2356` · NR | `360:2427` · NR | `360:2497` · NR | — | NR |
| `/viewers/[slug]` | `360:2568` · NR | `360:2624` · NR | `360:2665` · NR | — | NR · parameterized route |
| `/watch` | `288:524` · NR | `82:13101` · NR | `82:13426` · NR | — | NR |
| `/watch/films/[itemId]` | `360:2707` · NR | `82:13581` · NR | `82:13791` · NR | — | NR · parameterized route |
| `/watch/short-form` | `360:2782` · NR | `360:2851` · NR | `360:2919` · NR | — | NR |

## Verification

The full `node scripts/cloud-verify.mjs` run passed type-check, lint, production build, and all 1,867 tests with zero failures, skips, cancellations or todo. Lint reported 108 existing warnings and no errors. The route-cleanup checkpoint is verified separately before its push. No tests, checker rules, authentication guards, production data, Cloudflare settings, or workflows were changed.

Open work: resolve the homepage pixel differences; implement and compare each of the other 98 routes in the owner’s order; provide concrete record URLs and authenticated verification state for the affected routes; push page checkpoints only after their required comparisons and cloud verification pass.
