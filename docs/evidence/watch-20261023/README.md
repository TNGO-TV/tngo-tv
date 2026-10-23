# Watch implementation evidence — 23 October 2026

This is an implementation handoff, not release approval. All execution was in the saved cloud checkout. No Figma edits, production mutations, deployments, workflow edits, main-branch pushes or rights/media publication records were made.

## Frame references and current limits

| Screen | Figma source | Available capture | Status |
| --- | --- | --- | --- |
| Watch desktop | [82:13101](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=82-13101) | [1440](watch-1440.png) | Local unavailable state only; populated frame not checked |
| Watch phone | [82:13256](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=82-13256) | [390](watch-390.png) | Local unavailable state only; populated frame not checked |
| Watch TV | [82:13426](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=82-13426) | [1920](watch-1920.png) | Local unavailable state only; populated frame not checked |
| Player desktop | [82:13581](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=82-13581) | Blocked | No signed-ready real film in the local catalogue |
| Player phone | [82:13668](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=82-13668) | Blocked | No signed-ready real film in the local catalogue |
| Player TV | [82:13791](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=82-13791) | Blocked | No signed-ready real film in the local catalogue |

All six Figma source screenshots and their design context were read. The three local Watch captures were inspected: no horizontal overflow, real header navigation, hidden empty rows, Retry for unavailable data, and the phone bottom bar. They are not evidence that populated screens match Figma.

## Implemented

- Watch format tabs and separate Films, Stories and Flares rows, up to 12 items per row with working More pagination. Brand and creator video sources retain their publication, rights, profile and custody checks. Flares retain verified active channel and rights-backed publication eligibility.
- Neutral title bars, blank media tiles and the unconditional Carbon Hunter fallback were removed. Titles and channel names come from records. Only trusted 16:9 / 9:16 thumbnails and 4:5 Flare images are shown; other slots are omitted.
- Responsive full-width phone tiles, 20px gutters, horizontal snapping, Foundations token values and typography, plus desktop/TV rows from the referenced frames.
- Existing signed Mux film playback and lazy hls.js; external captions/fullscreen controls; requested fullscreen on phone landscape; Story next/previous tap and vertical swipe; TV arrow focus (including the first remote keypress) and Back.
- Hit/Miss and Bunker persist independently per authenticated viewer. Hit/Miss are mutually exclusive. Flip uses the native share sheet or clipboard. Auth, origin and publication checks guard writes. Saved film state is separate from Flare reactions.
- Anonymous Watch HTML has revision-keyed Cloudflare caching. Publication/profile/rights/media changes advance the revision transactionally, so old cached HTML cannot be selected on the next request. Cookies, bearer credentials, trusted identity headers and RSC requests bypass it. HTML browser caching stays disabled for withdrawal safety. Versioned public image bytes use immutable caching; page publication gates hide withdrawn items. Failed catalogue responses are not cached.
- Poster requests recheck publication before issuing a thumbnail-only token. Mux thumbnail resize/preserve options are signed claims. Existing Stream creators retain their signed Stream delivery and non-cropping thumbnail path.

## Verification method

Node v22.23.4 was downloaded from nodejs.org and its archive checked against the published SHA-256. Dependencies were installed with the repository's `npm run install:ci`; the lockfile is unchanged.

[Browser results](browser-interactions.json) exercise the actual React components in an isolated cloud Chromium harness at 390, 1440 and 1920: Play-triggered requests, captions, fullscreen/Back, Hit/Miss exclusivity, Bunker, D-pad navigation, error/Retry, Story next tap, previous swipe and the 9:16 media box at every tested width. The phone tile measured 350px. HTTP actions are substituted in that harness; the existing local Carbon Hunter MP4 is used only as playback test input. These checks do not prove signed Mux startup, hosted authentication, or real-device rotation. No screenshots of test content are included.

Reproduce the browser harness with Node 22.23.4, Playwright and cloud Chromium:

```sh
TNGO_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs \
TNGO_CHROMIUM_PATH=/usr/bin/chromium \
node scripts/acceptance/watch-browser.mjs
```

The SQL/API tests independently exercise viewer isolation, origin/auth/publication rejection, mutation semantics, signed image claims and cache invalidation. The combined migration rehearsal covers both fresh and populated upgrade paths and schema parity. Migrations 0076/0077 have not been applied to any hosted database.

## Blocked

- The first Figma asset export download returned HTTP 403 for the supplied wordmark URL. The download was stopped; no alternate access route was used. Existing repository branding/navigation assets remain. Exact Foundations static-asset matching is unverified, including phone navigation glyphs.
- This cloud checkout has no `.dev.vars`/`.env`, Mux signing key configuration, or populated local D1 catalogue. Real film screenshots, signed Mux playback/captions, first-frame-under-one-second acceptance, populated image LCP, and all six complete frame checks remain blocked. No production secrets or records were copied into testing.
- Real phone rotation and TV remote hardware have not been checked. Browser automation verifies fullscreen and keyboard controls only.
- Creator publication readiness currently permits Cloudflare Stream in the existing Creator pipeline. This change preserves that reviewed gate; it does not migrate creator ingestion, review or rights records to Mux.
- Mux posters use WebP/srcset. Stream posters and Flare image requests use width-only WebP/AVIF transformations when the existing IMAGES binding is configured, with original-format fallback when it is absent. That binding and populated-media speed acceptance are unverified here. Previously downloaded public images can remain in a viewer’s browser cache after withdrawal; catalogue/page checks remove withdrawn links.
- Lighthouse enforcement in a workflow belongs to the Brands lane; no workflow was changed here. The owner alone approves merge/release. Command must independently review these limits and the actual populated screens before approval.
