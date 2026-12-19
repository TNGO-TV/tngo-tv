# Social browser evidence

These captures come from `/social` on the built application Worker with disposable local D1/R2 data. The signed-in account and explicitly labelled posts are acceptance fixtures, not production content. Channel images are existing repository assets. No application requests are mocked or intercepted.

The matrix opens Chromium, Firefox and WebKit at 1440×900 and 390×844. It checks geometry, minimum text size, SVG proportions, console and failed requests, member Hit/Flip/Bunker/comment actions, and the full-screen Flare viewer's pause, hold, swipe, left/right tap, previous and close controls. Chromium at 390px also receives browser-native touch input through CDP. `browser-report.json` records each outcome separately.

- `desktop.png`: signed-in desktop feed.
- `mobile.png`: signed-in phone feed.
- `viewer.png`: full-screen Flare viewer.
- `signed-out-blocker.png`: actual signed-out `/social` entry, redirected to sign-up by the shared access map.

## Integration blockers

`lib/domain/access.ts` still classifies `/social/[[...path]]` as `member_unverified`. The Worker redirects visitors before this page executes. Exposing the implemented public preview requires the shared-lane owner to change that **page** classification to `visitor`, keeping `/api/social` authorization unchanged. This PR does not change the shared access map, paywall, authentication or API permissions.

Live signed Mux Story playback is not established by the local Flare-viewer evidence. No production session or playback credentials were used. The right rail uses the published channel registry; unpublished channels are not manufactured to fill its four featured slots. Future broadcast dates are not invented: the existing Watch link and published Stories remain available.

## Reproduction

Run `npm run install:ci`, `node scripts/cloud-verify.mjs`, then `node tests/browser/social-platform.mjs`. The browser runner requires the three corresponding Playwright browsers and their native libraries. It exits nonzero when the signed-out entry remains blocked; this is intentional, not a skipped acceptance requirement.

The test helper exposes the common local checker's existing D1/R2 handles in its HTTP mode. All application routes, publication gates, auth checks and reaction handlers still execute normally.
