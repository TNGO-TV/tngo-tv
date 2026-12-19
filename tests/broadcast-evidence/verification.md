# Verification after hosted failure review

Read the failing jobs in hosted [Verify run 50419585849](https://github.com/TNGO-TV/tngo-tv/actions/runs/50419585849) before rerunning checks. Failures were Contact (access map and all three rendered widths), Watch no-JavaScript first paint, and homepage `aria-prohibited-attr` in all nine accessibility browser/width jobs. Hosted type-check, lint, build, CodeQL, dependency/secret scan, shards 1/4 and 4/4, and offline journeys passed.

## Implemented fixes and focused proof

- Five files were explicitly lent: public Contact registration in `lib/domain/access.ts` and `lib/domain/public-browsing.ts`; calendar logo/headings in `app/calendar/calendar-showcase.tsx` and `.css`; Academy eyebrow in `app/academy/academy-home-view.tsx`. The access-map changes are exactly one `/contact` entry in each file, with no private route/API changes.
- Fixed the owned phone progress bar's prohibited generic-div label. Decorative bars use `aria-hidden`; the existing live counter supplies the accessible position announcement.
- Native checks: TypeScript, lint (0 errors), and production build passed via `TNGO_VERIFY_PART=checks node scripts/cloud-verify.mjs`.
- Focused unit tests: 48 passed (typefaces, access-map, calendar, CSS ownership, homepage states) plus 12 passed (Academy home and calendar integration/redesign). Scoped lint passed.
- Strict phone/homepage/Contact browser acceptance: 12 route/viewport checks passed at 1440×900 and 390×844. Footer and header Contact clicks work; direct Contact returns 200; four categories are present; homepage and Contact axe scans have no WCAG 2.1 AA violations. Fonts stay local, icons retain their proportions, no horizontal clipping, phone controls and native touch swipe work, and logos are static, unique, transparent and capped at 160×44.
- Existing rendered-page checker: 16 checks passed, zero failed, for the changed homepage, Contact, calendar, shooting-sports and Academy routes at 390/1440 including configured signed-in variants.
- Existing Chromium 1440 accessibility smoke: all seven public routes report zero violations.
- The Watch assertion was rerun only after the meaningful SSR fix below. No unchanged failing hosted job was rerun. The PR body records the final exact-head hosted outcome.

## Applied narrow loan: Watch document SSR chunking

Base `be1b8897c6497e8011c9a4c7ab7a1cb51437c708` has a green hosted [Verify run 50400192794](https://github.com/TNGO-TV/tngo-tv/actions/runs/50400192794). Its shard 2/4 log explicitly passes Watch first paint, and its downloaded build was independently checked locally: visible Watch main at 390px, 390×201px, no hidden ancestor. The current pre-fix bundle has a 0×0 main under `<div hidden id="S:0">`; computed display remains flex and visibility visible. This is server-rendered markup, not CSS hiding.

React's renderer defaults `progressiveChunkSize` to 12,800 bytes and can outline even completed boundaries when that budget is exceeded. In an isolated copy of the generated bundle, adding `progressiveChunkSize: Number.MAX_SAFE_INTEGER` to the existing document renderer yields a visible Watch main (390×204px) with no hidden ancestor. Source files were not changed for that experiment.

The coordinator lent **only `build/studio-ssr.ts`** for this regression. The applied fix sets `progressiveChunkSize: Number.MAX_SAFE_INTEGER` only for `/watch` and its descendants in the pinned HTML renderer. It leaves every other route's chunk budget, Studio's preload policy, existing `allReady` behavior and RSC streaming unchanged. The transform refuses missing or ambiguous upstream render markers. The obsolete unapplied patch is removed; no Watch route source or existing assertions were changed.

Final native proof after this change:

- `TNGO_VERIFY_PART=checks node scripts/cloud-verify.mjs`: TypeScript, lint (zero errors), production build passed.
- Seven focused tests passed, zero failures/skips: the original Watch first-paint assertion, document-loading policy, two new Watch policy/drift guards, homepage hydration, Studio overview comparison and Studio tab navigation.
- `TNGO_CHROMIUM_PATH=/usr/bin/chromium node tests/broadcast-watch-rendering.browser.mjs`: 390×844, 1440×900 and 1920×900 all return HTTP 200 without JavaScript, show the Watch main and contain zero hidden React segments. Hydrated header navigation to Brand Channels and back preserves the document and produces zero page errors. Screenshots and JSON report are in `after/`.
- Both ffmpeg tests pass natively with `/usr/bin/ffmpeg` and `ffprobe` 7.1.5-0+deb13u1: `MP4 picture size and duration come from the moov box` and `Rebuilt WebM removes metadata while retaining decodable 9:16 video`. Two passed, zero failed, zero skipped.

The preceding hosted run [50422683024](https://github.com/TNGO-TV/tngo-tv/actions/runs/50422683024) completed with 1,930 tests passed, the single Watch failure, and **two ffmpeg skips**. All nine accessibility jobs and all 378 rendered-page checks passed. The existing `ubuntu-latest` unit jobs run `install:ci` and the downloaded build; neither `.github/workflows/verify.yml` nor `scripts/install-ci.sh` installs ffmpeg or offers a setup input. The tests probe the executable directly and the hosted logs report it unavailable. There is no supported switch to enable these checks without changing the CI bootstrap outside this loan. No CI workflow or test skip logic was changed, and no duplicate run was requested. Final hosted results belong to the exact head recorded in the PR body.

No baseline failures are claimed. No social, Brand Studio, Studio or Account source was changed. No merge, main push or deployment was performed.

## Last 15 native verification lines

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
