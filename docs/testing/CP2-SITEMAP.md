# CP2 — sitemap and visitor journeys

13 September 2026. Baseline `9391cf2`; existing Site confirmed at live version 74 before changes. This checkpoint changes local source only. Publication belongs to the validated release checkpoint; version 74's approval is not reused for this build.

## Human-readable sitemap

All paths below are relative to `https://tngotv.com`. The XML sitemap is a public-route discovery inventory. **The current review build remains noindex** in both root metadata and Worker headers. No search-engine submission or indexing launch was performed.

| Area | Destinations and visitor journey | XML inclusion |
| --- | --- | --- |
| Home | `/`; navigation to Watch, Academy, Creators, Brands, Shooting Sports and `/#events`; `/#watch` opens the film section | Yes |
| Watch | `/watch`; `?channel=hardy-rifles`, `pof-usa`, `archon-firearms`, `grayboe-rifle-stocks`; return to the official channel or all brands | Base path only; filter variants excluded |
| Brands | `/manufacturers` → `/manufacturers/[slug]`; currently four verified founding channels listed above | Directory plus channels returned by the existing verified/active/disclosure eligibility service |
| Shooting Sports | `/shooting-sports`; `#programming`, `#contribute`, `#partners`; Creators and announced Get PRS Ready course links | Yes |
| Creators | `/creators`; `#offering`, `#studio`, `#joining`, `#terms`; eligible brand examples, Channel Studio and Course Studio entry | Yes |
| Academy discovery | `/academy`; subject query filters for range-days, precision-rifle, reloading and tactical-training; `/academy/firearms-101` is a subject landing page | Base and Firearms 101 landing only |
| Announced course plans | `/academy/upcoming/reloading-beginner`, `/get-prs-ready`, `/be-prepared-protecting-your-castle`, `/firearms-101` under the same upcoming prefix; Firearms 101 `#topic-1`–`#topic-3` | Excluded: announcements are not published learning records. A published course redirects its announcement to the real course |
| Published course | `/academy/courses/[slug]`; public overview, published curriculum and trailer when approved; `#course-access` joins/unlocks or continues learning | Only records passing the same publication, rights and instructor gates as the public catalogue; no 60-item UI limit |
| Learner and checkout | `/academy/library`, `/academy/learn/[courseId]?lesson=[lessonId]`, `/academy/checkout/[orderId]` | Excluded |
| Account entry | `/sign-in`, `/sign-up`, `/account`; `return_to` preserves the authorized destination | Excluded; live identity gates remain CP1 |
| Television | `/tv` → `/activate?code=…` → authenticated approval | Excluded utility flow; CP2 checks the public shell only; pairing/playback acceptance belongs to CP4 |
| Contributor access | `/channel-access`, `/brand-access`, `/channel-studio`, `/brand-studio`, `/course-studio` | Excluded; invites/grants stay server enforced |
| Owner Studio | `/studio` and accounts, academy, academy-layout, brands, brand-access, channel-access, broadcasts, enquiries, hardy, homepage, intake, media-review, migration, partners, processing and schema/direct-stream descendants | Excluded |
| Development preview | `/academy/course-preview` | Excluded; production not-found policy preserved |
| Machine endpoints | `/robots.txt`, `/sitemap.xml`; `/api/*` supports the application | Robots advertises canonical sitemap; APIs excluded |

## Changes and results

- Added dynamically generated XML sitemap using the fixed canonical domain. It includes no account, learner, checkout, Studio, preview, query or unpublished course URLs. Eligibility query failures fail the request rather than silently returning invented or stale dynamic records.
- Corrected the user-reported distorted lettering: the bundled condensed face was inheriting synthetic bold weights and negative tracking from older styles. Display rules now use its regular weight, nonnegative spacing and sufficient line height across the age gate, film labels and Academy text. Also fixed the course-plan mobile grid exceeding its available width.
- Robots now names the sitemap and excludes private/utility route families. Robots is discovery guidance, not an authorization control; existing server checks and review noindex headers are unchanged.
- Fixed Creators' hard-coded POF/Archon example links when a channel is absent, inactive or cannot be verified. Those cards now require the same eligibility result as their destination. The normal active-channel presentation and source imagery are preserved.
- Live anonymous HTTP crawl: 30 URLs, all discovered public page destinations returned 200; four intentional unknown routes returned 404; the missing live sitemap returned 404 as expected for version 74.
- Live Chromium: age-gate acceptance; all three Hardy collection anchors present after hydration; Academy no-match and reset; unknown Watch channel recovery; mobile menu navigation/closure at 390px; Firearms 101 topic deep link. The initial search probe ran before hydration and timed out; waiting for hydration allowed the same journey to pass. This is not represented as a confirmed app defect.
- Isolated local HTTP crawl: 23 URLs, no broken discovered internal links or missing server-rendered anchors; sitemap and robots returned 200. A migrated SQL fixture course rendered at its published URL and appeared in the actual serialized XML. Initially absent brand fixtures exposed the Creators defect; the final crawl proves those unavailable destinations are no longer linked.
- Typography follow-up: 32 local Chromium route/viewport checks across Home, Watch, Academy, Firearms 101 plan, Creators, Shooting Sports, Brands and Hardy. Checked 360px, 600px, 1440px and emulated 200% browser zoom (720 CSS pixels at DPR 2); no remaining heavy/negative-spacing condensed text, age-heading clipping or page overflow. Inspected corrected age-gate and homepage screenshots. This is Linux Chromium evidence, not a Windows-device test.
- Five focused integration cases cover migrated publication queries, instructor deactivation, draft exclusion, canonical URL escaping/deduplication, eligibility-query failure, brand status/disclosure gates, robots/noindex preservation, and Creators active/missing/error states.

## Evidence and reproducibility

- `evidence/CP2-live-crawl.json`: live HTTP baseline; server HTML anchor candidates are not browser failures. All four candidates refer to the three Hardy sections subsequently confirmed in Chromium.
- `evidence/CP2-live-browser.json`: live anonymous browser checks. Non-GET requests were blocked, so this is not payment, contact submission, film-playback or provider acceptance.
- `evidence/CP2-local-crawl.json`: current-source local HTTP checks against an isolated migrated fixture database; no live catalogue or production storage was used.
- `evidence/CP2-typography/`: corrected screenshots and 32 browser typography/geometry checks; reproduce with `scripts/acceptance/typography.mjs` and an explicit `TNGO_PLAYWRIGHT_MODULE`.
- `evidence/CP2-validation.json`: final verifier and scope summary.

Repeat the HTTP crawl with Python 3: `python3 scripts/acceptance/public-crawl.py https://tngotv.com /tmp/tngo-public-crawl.json`. It only follows same-origin public page links and exits unsuccessfully for broken discovered destinations; missing server-rendered anchors are reported separately for hydrated inspection. It does not follow mail links, send messages or traverse private workflows.

Repeat the live browser probe with `TNGO_PLAYWRIGHT_MODULE` pointing to an installed Playwright module: `node scripts/acceptance/public-navigation.mjs https://tngotv.com /tmp/tngo-public-navigation.json`. Requires Chromium and its Linux libraries; no dependency or lockfile change was needed here. It is a baseline probe for the currently announced courses and Hardy collections, not a permanent assertion that those records must always exist.

Run `node scripts/cloud-verify.mjs` for the complete application verifier. The default preview database in this checkout lacks `course.paywall_enabled`; it was left untouched. For this check, a separate ignored local D1 state was initialized with all repository migrations and the existing paid-course fixture under `.sites-runtime/cp2-state`, using the placeholder local binding ID. A temporary Vite config selected that state; it was removed after verification. No production migration, fixture publication, R2 import or provider mutation was performed. CP3 should use a fresh migrated isolated database, not assume the default preview database is current.

## Remaining readiness gates

- CP2 source is validated locally, not deployed. Verify `/sitemap.xml`, robots and the Creators condition on the actual release at CP6. Keep noindex until a deliberate indexing launch decision; public access alone does not change this safeguard.
- Preserve CP1-01 through CP1-04 for real inbox/login/recovery, Google consent and hosted role acceptance. CP2 does not close them.
- Approved live course/payment/progress acceptance belongs to CP3; TV pairing, enquiries and complete media playback to CP4. No real provider, physical TV or signed-in user acceptance is claimed by the public crawl.
