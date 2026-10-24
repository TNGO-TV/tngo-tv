# Brands implementation acceptance — 23 October 2026

Scope: `/brands` and the POF USA, Hardy Rifles, Archon Firearms and Grayboe channel pages. Built from `claude/integrate-lanes-20261009` at `c0b6ec7fcee518d34e7b5c7cdce2ac2798f3904e`, on `codex/brands-channels`, with Node 22.23.4. Shared ChannelPage supports the agreed channel kinds; this change connects only the assigned Brand pages.

## Validation

- `npm run install:ci` — passed with Node 22.23.4 and the existing lockfile.
- `npm run lint` — passed: zero errors, 124 warnings. Changed follow-up files also passed focused lint.
- `npm test` — passed: 3,819 passed, zero failed, 23 skipped. The subsequent complete verifier includes the added Flare derivative test.
- `TNGO_TEST_CONCURRENCY=4 TNGO_TEST_TIMEOUT_MS=1200000 node scripts/cloud-verify.mjs` — passed: identity, type-check, lint, production build and all 3,843 tests (3,820 passed, zero failed, 23 skipped). The test process was paused during isolated performance measurement; no cases were excluded.
- Follow-up type-check/build and focused regressions passed after the final cache, font, modal and profile adjustments: 12 media/analytics/typeface tests, 51 public-page/account/authority tests and 45 profile authority tests. The final server-only profile preference uses the approved dark logo when supplied; it does not change this preview's legacy brand records or client assets.
- `brands-browser.mjs` — passed all 35 public width checks and the isolated component checks. Native age-modal behavior was additionally checked with external JavaScript blocked: the modal is already open, and entry remains disabled until hydration.
- `brands-lighthouse-ci.mjs` — passed the complete new disposable local setup and all five Lighthouse 12.8.2 mobile audits after the three-weight update: 93/93/92/93/92, CLS 0. Full JSON reports are refreshed beside this document. Node 22.23.4 locked reinstall, production build, full lint and 12 focused channel/media/cache/typeface tests also passed on this follow-up. The Foundations header now accepts server-supplied account navigation, so disabled authentication does not download the account SDK. Configured authentication keeps the existing provider and navigation. A further 45 account/public-shell regressions, type-check and browser checks passed, including no account SDK request in the unconfigured preview. Initial full-suite receipts above apply to the preceding feature commit; the updated PR runs the unchanged full verifier plus the new Lighthouse job.

## Evidence boundaries

Screenshots and measurements are from the built Cloudflare Worker on cloud-local `127.0.0.1:5197`, not the hosted test site. Only repository migrations and the existing four signed-brand identities/logos populate this isolated preview. There are no seeded films, Stories, Flares, invented rights, titles or About paragraphs. Empty content rows and Play are hidden. An isolated, uncaptured component harness exercises populated row geometry and player controls with synthetic test metadata and a deliberately denied playback endpoint; it is not evidence of real Mux playback.

Public checks cover 360, 390, 430, 768, 1024, 1440 and 1920 widths: horizontal overflow, native header sizes, 20px phone gutters, brand links, carousel arrows, focused Enter destination and phone swipe. Screenshots cover 390, 1440 and 1920 for all five screens, plus the bottom of each phone page. Component checks cover 1/2/4 Film and Flare tiles, 1/3/6 Story tiles, full row width, 12-item cap, deferred Flares, no playback request before a tap, Story navigation and close/focus restoration. Public browser checks disable service workers to test the current build; Lighthouse uses a fresh browser and normal first-visit behavior including the existing age gate.

## Decisions from the approved frames and owner defaults

- Existing brand logos on dark tiles/banners are the expressly permitted fallback while real, correctly shaped media is unavailable. No dimension labels or Figma Slot tags reach public pages.
- Exact 16:9 films, 9:16 Stories and 4:5 Flares qualify. Wrong-shape records are excluded, never cropped or padded. Phone banners use a real Story when available, otherwise the authentic logo on dark; landscape stills are selected only at 768px and above. See the later Command correction receipt below.
- New verified, published brands enter the directory through the existing profile authority. Pending, withdrawn and unverified profiles cannot enter through this presentation adapter.
- Existing publication/rights authority is checked before serving stills or cached HTML. Versioned edge caches reuse bytes; browser responses revalidate so withdrawals are not trapped behind an immutable browser cache. This deliberately prioritizes revocation over the spec's literal immutable-browser suggestion.
- Stills use signed Mux thumbnails, WebP widths 320–2560 and a deterministic first-second time bounded to half the film duration. No per-brand production still time is claimed: there are no eligible local films to inspect. Strong-frame selection remains a media acceptance item when actual brand records are available.
- The latest owner instruction limits Brands to three weights: 400 for body/metadata, 700 for navigation/titles/buttons and 800 for display headings. These are static instances of the existing Plus Jakarta Sans, with Latin WOFF2 preloads, full Unicode fallback and `font-display: swap`. Navigation 600 and metadata 500 map to 700 and 400 respectively; existing sizes/colours stay. The family alias and tokens are scoped to Brands, including its shared footer, without changing other routes.
- Foundations icon silhouettes were exported directly through the official Figma tool after the asset URL fetch returned 403. They are native 24px masks colored with the existing tokens; no redraw or new artwork. See `asset-provenance.json` for source nodes and derivative provenance.
- Titles reserve two lines and remain readable if longer; no truncating clamp. Follow uses an authenticated private preference and adds migration 0076. No live migration was applied.
- Public HTML is cached by build and a revision of the existing publication, asset, artwork, workspace and rights state. Authenticated/cookie/RSC requests bypass. PostHog web-vitals capture is enabled on Brands using the existing anonymous US configuration; no analytics key was added.

## Screenshots and performance

Phone full-page captures retain the fixed bottom navigation at the original 844px viewport boundary. The additional bottom-viewport capture shows content scrolling above it; this avoids disguising fixed elements by artificially stretching the viewport.

| Screen | Desktop 1440 | Phone 390 | TV 1920 | Phone bottom | Mobile score | First-visit LCP | CLS | JS transfer / decoded |
|---|---|---|---|---|---:|---:|---:|---:|
| Brands opening | [image](brands-1440.png) · [Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=54-2) | [image](brands-390.png) · [Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=54-53) | [image](brands-1920.png) · [Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=54-99) | [image](brands-390-bottom.png) | 93 | 2.83s | 0 | 102.7 / 308.9 KiB |
| POF USA | [image](pof-usa-1440.png) · [Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=94-2441) | [image](pof-usa-390.png) · [Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=94-2665) | [image](pof-usa-1920.png) · [Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=94-2940) | [image](pof-usa-390-bottom.png) | 93 | 2.80s | 0 | 104.7 / 313.2 KiB |
| Hardy Rifles | [image](hardy-rifles-1440.png) · [Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=94-3167) | [image](hardy-rifles-390.png) · [Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=94-3391) | [image](hardy-rifles-1920.png) · [Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=94-3666) | [image](hardy-rifles-390-bottom.png) | 92 | 3.02s | 0 | 104.6 / 313.2 KiB |
| Archon Firearms | [image](archon-firearms-1440.png) · [Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=94-3893) | [image](archon-firearms-390.png) · [Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=94-4117) | [image](archon-firearms-1920.png) · [Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=94-4392) | [image](archon-firearms-390-bottom.png) | 93 | 2.80s | 0 | 104.6 / 313.2 KiB |
| Grayboe | [image](grayboe-1440.png) · [Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=94-4619) | [image](grayboe-390.png) · [Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=94-4843) | [image](grayboe-1920.png) · [Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=94-5118) | [image](grayboe-390-bottom.png) | 92 | 3.02s | 0 | 104.6 / 313.2 KiB |

All 15 main screenshots were visually inspected against the approved device frames, with the owner-approved real-content fallback. Screenshot evidence covers the displayed local state, not unpublished media or live provider behavior.

## Blocked

- Hosted test-site acceptance: the read-only request to `https://tngotv.com/api/v1/channels/founding-brands` failed with curl exit 56 / HTTP 000. OWNER-DEFAULTS prohibits trying alternate routes. No hosted screenshots, real hosted sign-in/follow, playback or provider timings are claimed.
- Real brand media: the local catalogue has no published qualifying films or Stories, and no Mux thumbnail-signing credentials. For all four brands, a proper 2560×1440 film/banner still and a 1080×1920 Story still are unverified/unavailable in this preview. This is not a claim that the hosted brand catalogue lacks them. Repository logos are the only displayed brand assets. Native 1200×1200 channel marks also need brand-supplied assets; current authentic logos are shown whole.
- Real-media speed: banner loading under 2 seconds and playback under 1 second require those actual approved records and provider access. The measured first-visit LCP belongs to the existing age-entry screen, not a real brand banner. The JS report includes both compressed transfer and decoded sizes; only transfer is below 150 KiB.
- Cloudflare Images transformation and PostHog delivery are covered by code/unit checks, not a live provider test. No live configuration was changed.
- Hosted configured Lighthouse remains unverified: the isolated audit has no Clerk/PostHog keys or published media. The new permitted `brands-lighthouse` job in `verify.yml` enforces >=90 on all five built local pages on every PR, uploads full reports, and uses only disposable local D1 state. It does not stand in for hosted provider acceptance.

Not merged, integrated, published or deployed. Owner/Command review and the runbook's hosted journeys remain separate gates.

## Command corrections: BRANDS-03 / BRANDS-04

[Current correction scope and evidence](COMMAND-CORRECTIONS.md) supersedes the earlier phone fallback and four-logo-only optimization. [All 56 banner combinations](banner-regression/viewport-results.json) include request-level checks; approved-logo screenshots are in that directory. Earlier validation totals above are historical, not a claim about the correction head. The PR records current-head verification. Hosted withdrawal, populated Figma, real-media performance and provider acceptance remain held.

## Latest geometry and timestamp correction

[BRANDS-03 / BRANDS-05 evidence](BRANDS-03-05.md) supersedes earlier fallback-geometry acceptance. All phone media states now retain the full 9:16 banner and lower-banner identity. The regression suite includes deterministic `.999Z` timestamp coverage. Current-head push and PR verification results are recorded in the PR.
