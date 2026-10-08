# Creator release custody browser acceptance — 2026-10-08

Tested source base: `4e9e45b54d014c1aba6cd75568abce7882e8b1d3`. This supersedes the older Creator browser evidence for retained-original release acceptance. The previous harness and evidence remain preserved.

The reusable `scripts/acceptance/creator-release-browser.mjs` now imports the integrated `tests/helpers/creator-release-fixture.mjs` by default. It uses actual Creator release controls, public Creator components, release APIs, active-owner/same-origin guards, publication/custody services and playback/captions handlers against migrated SQLite. Only identity ingress, neutral artwork, the synthetic provider-token signer and transport fixture are substituted. External browser requests are blocked. The watch URL probes actual public eligibility but does not render/decode provider video or claim real CDN playback.

Six browser journeys passed:

1. Provider-only private playback remains ready while explicit public release is disabled, forced publication rejects with 409, and public playback/captions/watch stay absent without token signing.
2. An exact same-channel immutable retained-original receipt permits explicit owner publication, the public series/film link and playback/captions.
3. A stale withdrawal rejects without changing the published snapshot; a refreshed withdrawal revokes the film and stops player/caption access before signing.
4. Current rights revocation removes public film, playback and captions.
5. Current custody revocation removes playback/captions while permitting explicit owner withdrawal.
6. Foreign-origin and revoked-owner requests fail through the actual guards.

`acceptance.json` records all six passes, HTTP outcomes, zero page errors and `productionChanged:false`. Desktop (1440 px) and mobile (390 px) images were visually inspected: no horizontal overflow or clipped controls; reviewed film/series hierarchy, supplied palette and neutral placeholders remain intact. No live profile, identity, release, provider asset or storage object was changed.

Focused regression command:

```
TMPDIR=/srv/ammosync/workspaces/tngo-next15-templates-20261008/work/tmp node --test tests/creator-media-publications.test.mjs tests/creator-release-custody-ui.test.mjs tests/public-watch-page.test.mjs tests/public-watch-film.test.mjs tests/public-flares.test.mjs tests/commerce-merchandise.integration.test.mjs
```

Result: 137 passed, 0 failed. Focused ESLint passed for the new browser script. Type-check and build also passed after the separate merchandise corrections; this acceptance checkpoint changes no production source.
