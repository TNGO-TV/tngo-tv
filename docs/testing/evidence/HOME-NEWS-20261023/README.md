# Homepage, News and Sporting calendar — implementation evidence

Scope: owner code-phase brief of 23 October 2026. Branch `codex/home-news`; PR target `claude/integrate-lanes-20261009`. Node 22.23.4. No release, workflow changes, integration-branch push, live migration, Notion mutation or live content publication.

## Screens

These screenshots are from the built application on a **cloud loopback preview**, not tngotv.com. All five routes return 200 at 390, 1440 and 1920; `browser.json` records console errors and horizontal-overflow checks. Screenshots dismiss the existing age gate using its normal session preference; Lighthouse uses a new visitor session and includes the age gate.

| Screen | Figma desktop / phone / TV | Screenshots |
|---|---|---|
| Homepage | [77:457](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=77-457) / [78:560](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=78-560) / [75:4246](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=75-4246) | [390](homepage-390.png) / [1440](homepage-1440.png) / [1920](homepage-1920.png) |
| News | [50:97](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=50-97) / [50:146](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=50-146) / [75:4779](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=75-4779) | [390](news-390.png) / [1440](news-1440.png) / [1920](news-1920.png) |
| Article | [50:119](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=50-119) / [50:165](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=50-165) / [75:4780](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=75-4780) | [390](article-390.png) / [1440](article-1440.png) / [1920](article-1920.png) |
| Sporting calendar | [100:18788](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=100-18788) / [100:19060](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=100-19060) / [100:19239](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=100-19239) | [390](calendar-390.png) / [1440](calendar-1440.png) / [1920](calendar-1920.png) |
| Event detail | [100:18952](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=100-18952) / [100:19156](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=100-19156) / [100:19403](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=100-19403) | [390](event-390.png) / [1440](event-1440.png) / [1920](event-1920.png) |

## Content and media provenance

The loopback D1 copy contains the **existing Published** Notion Monday MUSE edition `monday-muse-2026-10-12`, read through the connected Notion app, and the three real event records already present in `lib/domain/featured-events.ts`. The existing publication status and text were preserved. No invented article, brand, event, course, image or homepage seed was added. Loopback data is not committed as a default public seed. The event migration starts empty.

The published edition's uploaded photo is **6000×4000 (3:2)**. It is hidden, not cropped, stretched into 16:9, replaced by branding, or letterboxed. The article remains readable. Correctly shaped editorial photos are shown at 16:9; future imports reject wrong-shaped photos. The news image route already resizes by width without cropping.

No published homepage media exists in the available local dataset. Its sections therefore hide as instructed; the static dark hero, navigation and Join remain. This evidence proves the published-content/empty-media state, **not a populated visual match for every Figma slot**. Full rows use only existing published records, never padding tiles.

## Owner media slots

`home_media` holds one owner-published record per slot. `width` and `height` describe the original; mismatched aspect ratios fail closed. `title`/`alt` are owner-supplied, never generated. `href` is used for app download badges.

- `hero` 16:9; `hero-phone` 9:16; `intro` 16:9.
- `channel-brands`, `channel-creators`, `channel-academy`, `channel-news`: 16:9.
- `films` 16:9; `stories` 9:16; `flares` 4:5.
- `app-screen` 390:844; `app-icon` 1:1; `app-store` and `google-play` 3:1.
- `opportunity-brands`, `opportunity-instructors`, `opportunity-creators`: 4:5.
- `academy-firearms-101`, `academy-skills-and-training`, `academy-gunsmith`, `academy-sport-shooting`, `academy-advanced-skills`: 16:9.

News reads Notion `Section` / `Sub-category`; missing Section falls back to Feature. Existing series/source identity and Approved/publication gates are retained. Brand Spotlight uses explicit approved article links (or optional editorial ID fields) to existing released media. Playback, brand identity and media rights still pass through the existing public media readers; unrelated brand media is not substituted.

The public Watch reader may return a landscape channel hero for a short-form video. It is not reused as a portrait Story poster; the Story link remains available without an unverified image. A correctly shaped poster source is still needed for that populated media state.

Calendar management is `/studio/calendar`, protected by the existing owner Studio layout and owner-only API with same-origin writes, bounded bodies, validation, optimistic edit versions and audit receipts. No public add/edit route exists.

## Verification

- Node 22.23.4; `npm test`: 3,816 passed, 23 skipped, zero failures on the earlier implementation.
- Corrected full `node scripts/cloud-verify.mjs`: type-check, lint, production build and complete suite passed — **3,818 passed, 23 skipped, zero failures**. Concurrency 4; timeout 2,400,000ms.
- The final follow-up stopped assuming image dimensions in Studio and corrected a comment in `lib/domain/news-image.ts`; the public import-validation values were unchanged. Final-source type-check, `npm run lint` (125 warnings, zero errors), `npm run build` and 16 focused calendar/news/font tests passed after it. `validation.json` distinguishes these runs; no final-source full-suite rerun is implied.
- Fifteen responsive screenshots: all five public routes at 390/1440/1920 return 200 with no horizontal overflow or browser page errors. `browser-semantics.json` additionally checks native hero dimensions, missing-photo metadata, empty-media hiding and month navigation. `tv-keyboard.json` checks arrow movement with a visible 3px focus outline on all five routes.

## Lighthouse mobile — local, three cold runs

Three fixed, fresh-profile runs per page on the final built app, using Lighthouse mobile defaults and the existing age gate. The loopback transport adds Brotli/gzip only to model edge compression; **these are not tngotv.com scores**. No application responses, code, auth gates or media were removed for measurement. All runs and raw reports are retained. The per-page performance median is reported, including lower individual runs; it does not mean every run scored 90. The earlier single pass is retained separately in `lighthouse-initial-scores.json` and `lighthouse-{screen}.json`.

| Screen | Runs 1 / 2 / 3 | Median performance | Accessibility | Median-run report |
|---|---|---|---|---|
| homepage | 89 / 90 / 91 | 90 | 100 | [JSON](lighthouse-run2-homepage.json) |
| news | 92 / 90 / 91 | 91 | 100 | [JSON](lighthouse-run3-news.json) |
| article | 91 / 90 / 91 | 91 | 100 | [JSON](lighthouse-run1-article.json) |
| calendar | 90 / 90 / 90 | 90 | 100 | [JSON](lighthouse-run2-calendar.json) |
| event | 90 / 90 / 81 | 90 | 100 | [JSON](lighthouse-run1-event.json) |

## Font transport

The original, licensed Plus Jakarta Sans variable TTFs remain intact. WOFF2 files were losslessly generated from them, preserving all 1,188 glyphs, glyph order, family and variable axes; `font-conversion.json` records sizes and hashes. No typeface, glyph subset, weight, colour or font size changed.

## Blocked / limits

- No matching 16:9 photo for the available Published edition; no published homepage hero/intro/channel/format/app/opportunity/Academy media. Populated visual acceptance needs these owner assets.
- No published Brand Spotlight article with its review-film/shooting-day media associations and verified portrait Story posters in the available source. The branch includes the renderer and publication/association tests, but cannot honestly provide a populated Brand Spotlight screenshot. [Desktop 75:4781](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=75-4781), [phone 75:4782](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=75-4782), [TV 75:4783](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=75-4783).
- No authenticated owner browser session: the Studio API authorization and publication flow are tested against isolated D1, but the protected form is not claimed browser-accepted.
- Figma component context/screenshots were accessible; temporary static asset downloads returned HTTP 403. Existing repository TNGO/ShotBonus wordmarks and navigation glyphs were reused. This is an asset-download limitation, not a Figma-file access failure.
- The existing root policy and install-help footer remains below the page footer. It belongs to the shared application shell and is not a newly invented Homepage section.
- No test-site deployment is authorized in this lane. Test-site screenshots and actual tngotv.com Lighthouse acceptance remain for Command after the owner-approved merge. Local Lighthouse reports are labelled with their loopback origin. The local transport proxy adds only compression, matching Cloudflare's edge transport; it does not remove application code or substitute responses.

## Command HOME-01 correction

The original app badge CSS selected the first rendered link as the square icon. If the icon was missing, unpublished or lacked a link, a 3:1 store badge could therefore become square. Links now carry their actual `data-slot`; only `app-icon` receives the existing 64×64 icon geometry. Store badges retain 156×52 on desktop/TV and 135×45 on phone, regardless of which other slots render. No substitute assets were added.

The page-state regression covers missing icon, icon without href, unpublished icon, each store alone, all slots and icon alone. All 36 page-state tests passed. `home-01-slot-geometry.json` records 21 computed-layout cases (seven states × 390/1440/1920) using the actual renderer and CSS, with all image requests blocked. These are isolated test records, not published content, screenshots, assets or database seeds. Existing screenshots remain pinned to `f37d1bf8`; they do not demonstrate a populated app section. Missing media, owner Studio browser acceptance, exact asset parity, the shared-shell footer and served-site acceptance remain blocked.

HOME-01 follow-up checks: Node 22.23.4, type-check, lint (125 warnings / zero errors) and production build passed. The complete suite and Lighthouse were not rerun for this bounded slot-geometry fix; exact-head CI remains a separate pending gate after push.

## Shared App API follow-up

The existing News feed now serializes its actual `section` and `subCategory`, preserving the Feature fallback and legacy fields. Homepage keeps `content` and adds approved published `media` plus the next five published `events`. New public calendar list/detail handlers reuse the existing services and allowlist public fields; no Studio endpoint, actor/audit data or write handler is exposed.

[Exact methods and schemas for App](../../../api/HOME-NEWS-CALENDAR.md), [contract receipt and source hashes](shared-api-contract.json), and `tests/home-public-api.test.mjs` record the shared contract. Node 22.23.4: type-check, lint (125 warnings / zero errors), production build, 36 focused API/News/calendar tests and 42 existing Homepage/page-state tests passed. The full suite and hosted acceptance were not rerun or claimed. No production data, credentials, security configuration, workflow or migration was changed. Existing acceptance holds and Command’s integration/test-workflow approval gate remain in place.
