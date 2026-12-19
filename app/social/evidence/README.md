# Social browser and access evidence

These captures come from the built application Worker at `/social`, using disposable local D1/R2 data. Signed-in accounts and labelled posts are acceptance fixtures, not production content. Channel images are existing repository assets. No application requests are mocked or intercepted.

`browser-report.json` records all 12 signed-out/signed-in cases: native Chromium 141.0.7390.37, Firefox 142.0.1 and WebKit 26.0, each at 1440×900 and 390×844. All passed with zero browser console errors, failed requests, horizontal overflow, distorted SVG icons, or text below 12px. Mobile navigation targets meet 44px. The desktop rail, stream and discovery columns measure 248px, 640px and 320px.

Member checks exercise the existing Hit, Flip, Bunker, comment, feed-tab, search and Follow handlers. Full-screen Flare viewer checks cover pause, hold, swipe, left/right taps, previous and close; Chromium mobile also receives browser-native touch input. Visitors see the real publication-filtered feed and public Flare viewer; reactions open Join.

## Screenshots

- `desktop.png`: signed-in desktop feed.
- `mobile.png`: signed-in phone feed.
- `viewer.png`: full-screen Flare viewer.
- `signed-out.png`: public desktop feed with sticky Join banner.
- `signed-out-mobile.png`: public phone feed with mobile navigation and Join banner.
- `visitor-viewer-mobile.png`: visitor's full-screen public Flare viewer.

## Exact public landing exception

The owner lent only the exact `/social` landing entry in the two shared policy files. `lib/domain/access.ts` adds `"/social": publicRead`; GET/HEAD are public and writes still require membership. The unchanged `/social/[[...path]]` catch-all remains `member_unverified`. `lib/domain/public-browsing.ts` adds only literal `/social`, so visitors use the existing Join navigation without loading authenticated session UI. The page derives its signed-in member state through the existing server `getAccess()` function; no member records are serialized into its public-data projection.

`access-proof.json` records 31 route/method classifications and verifies that removing these two exact added lines restores both policy files byte-for-byte to the prior PR head. No `/contact` entry, API rule, catch-all, asset permission or write guard changed.

`protection-report.json` records requests through the actual built Worker:

- Eight deeper member pages return 307 to sign-up; POST `/social` returns 303.
- Twenty-two private API reads/writes return 401 with `AUTHENTICATION_REQUIRED` and `private, no-store` caching. These include feed, messages, notifications, profiles, images, Stories, Story playback, posting, comments, follow and reactions.
- Unsigned Story-source access returns 404.
- Denied writes leave Social profile, Flare, comment, message and Story row counts unchanged.
- Live public channel Flares render; removed Flares, unverified-channel Flares, member drafts, messages and comments do not enter visitor HTML in all six browser/viewport cases.
- A visitor Story-preview component test confirms that signed playback is never mounted. Approved public Story metadata can appear, but viewing its member video opens Join. Existing playback authorization is unchanged.

Signed-in landing responses also retain `private, no-store` in all three browsers. The existing official-channel playback handler explicitly marks short-form Stories as members-only. Neither Social HTML nor Flight is added to shared page caching.

The existing Social authorization/publication tests also pass, covering signed-out, unpaid and unverified write denial, cross-origin rejection, verified member success, block/follower privacy, and forged/invalid session rejection before storage access.

## Hosted Verify regression checks

The initial head `3e44a6c109f6c604867374bad3b65d103ef808a0` failed only rendered-page checks in [Verify run 50421217072](https://github.com/TNGO-TV/tngo-tv/actions/runs/50421217072): the compact mobile header lacked the site-header identity, and the inbox list was marked as a second complementary rail. All four test shards, typecheck/lint/build, audit, CodeQL, journey and nine browser/accessibility jobs passed.

The follow-up identifies the compact mobile header correctly and marks the conversation list as primary content. The unchanged hosted acceptance checker now passes all 15 Social routes at 390, 1440 and 1920px: 45 checks, zero failures. See `rendered-pages-report.json`. This generic checker lacks local Mux signing configuration and logs the existing safe Story-source-unavailable fallback; the dedicated Social matrix supplies disposable signing configuration and has no browser/network failures.

## Reproduction and limits

Run `npm run install:ci`, `node scripts/cloud-verify.mjs`, then `node tests/browser/social-platform.mjs`. Install all three corresponding Playwright browsers and their native libraries; no substitute browsers are used. The browser helper exposes the common local checker's D1/R2 handles in HTTP mode without altering application handlers or authorization.

Live production Mux Story playback is not established by these local captures. No production session, data or credentials were used. The featured-channel rail shows only the existing verified/published channel registry; missing channels and future broadcast dates are not fabricated. The existing Watch destination supplies broadcast discovery.

## Pending shared test lending

`pending-shared-test-updates.patch` contains only the matching Social expectations in `tests/access-map.test.mjs` and `tests/member-cache-separation.test.mjs`. These files were not lent with the two shared policy lines, so the patch is proposed and **not applied**. Their three existing assertions still assume the exact landing is private. Temporary isolated copies with this patch pass all four tests and strengthen the checks for root writes, deeper member paths, and signed-in HTML/Flight cache isolation. No API or authorization assertion is removed.
