# Verification record

Base: `be1b8897c6497e8011c9a4c7ab7a1cb51437c708`. All source changes are on `work/tngo-broadcast-type-home-polish`; there was no merge, deployment, or direct push to main.

- Native Playwright launch: passed. Use system Chromium 154 through `TNGO_CHROMIUM_PATH=/usr/bin/chromium`; the downloaded Chromium 141 lacks H.264/AAC.
- `TNGO_VERIFY_PART=checks node scripts/cloud-verify.mjs`: passed TypeScript, lint (0 errors, 129 warnings), production build.
- Latest focused unit/regression run: **78 passed, 0 failed**. Covers typography assets/ranges/preloads, CSS ownership, trailer, header, homepage states, contrast, Studio token contracts and Miniflare guard. Existing style assertions retain exact required values while accepting formatter whitespace.
- Full unit/browser suite snapshot: **1,906 passed, 27 failed**, with no skips, across 1,933 tests. This was an intermediate revision with the downloaded browser and an unwritable Wrangler registry. Do not treat it as a green final suite.
- System-browser retry: 7 of 11 passed, including live/recorded video, channel editor invitations, free-film audience counting, Mux telemetry, invited-member checkout/deletion and Academy journey. Three remaining failures were Wrangler registry startup; the fourth was Watch's no-JavaScript first paint.
- After setting `WRANGLER_REGISTRY_PATH=/workspace/broadcast-wrangler-registry`: **6 of 6 passed** (public first/repeat navigation, public visitor routes and byte-identical Tailwind output).
- The previous source/harness assertion failures and missing deleted-file guard were fixed and passed in the 78-test focused run.
- Outstanding reproduced failures: `/contact` access-map registration and the strict real footer-to-Contact browser navigation; `tests/watch-first-paint.test.mjs` still finds `main.wxMain` not visible with JavaScript disabled. Watch and access-map source are outside this lane. The whole 1,933-test suite has not been rerun after all targeted fixes.
- Diagnostic browser evidence: 1440×900 and 390×844, with explicit Contact failure capture. Homepage, shooting-sports, Watch, Academy and News return 200, no horizontal overflow or browser errors, and visible SVG aspect ratio differences below 0.05. Local fonts load without external font requests. Artwork, selection, keyboard, mouse and native touch swipe pass. Contact returns 404 directly and its footer link opens Members only.
- Logos/calendar and the Academy route eyebrow remain ownership blockers, not passing acceptance items. `ownership-pending.patch` applies cleanly but is not applied.

Production/live behavior has not been verified or deployed. Screenshots use the local production Worker with migrated fixture/empty data.

## Last 15 lines of final checks verification

```text
  ├ ƒ /viewers/:slug
  ├ ? /watch
  ├ ƒ /watch/films/:itemId
  └ ƒ /welcome

  λ API  ƒ Dynamic  ? Unknown

  ? Some routes could not be classified. vinext currently uses static analysis
    and cannot detect dynamic API usage (headers(), cookies(), etc.) at build time.
    Automatic classification will be improved in a future release.

  Build complete. Run `vinext start` to start the production server.


[TNGO] All checks passed. No deployment or production data changes were performed.
```
