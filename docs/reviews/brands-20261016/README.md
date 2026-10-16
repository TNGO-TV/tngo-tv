# Brands rebuild — independent review requested
STATUS ONLY. No independent PASS or release authorization is asserted.

## Exact candidate and design
Application candidate: 3b181c12b6c3e38c606503c0473d20648e06b5f1.
Pinned upstream: 3b5517f70818b7ec4ddac7b8a074a0395cf0c72f.
Branch: review/brands-20261016-rebuild. This evidence commit adds documents/screenshots only.
Authoritative [approved Brands reference](https://www.figma.com/design/JQDhlv08gq6jJj4YgFAU6Q?version-id=2411013607647297212), copied natively from original TNGO LrmLv0ZJTxj9ILILjCwULx. No Figma changes during rebuild.

| View | Original channel → copy | Original directory → copy |
|---|---|---|
| Desktop/Laptop | 7:2 → 6:19 | 44:498 → 2:29 |
| Phone | 23:2 → 6:214 | 44:471 → 2:2 |
| TV | 23:96 → 6:307 | 44:528 → 2:59 |

Four signed brands use the same existing approved structure: three uncropped 16:9 video placeholders → Short Stories → Flares → four unlabelled images. Real source identity, hero/logo, description, disclosures, contact recipients and public image records are retained. No MP4 retrieval, video playback, live media mutation, invented posts/titles/durations or commercial rules.

## Review comparisons
Open the pinned Figma channel nodes beside each rendered capture below. These are actual isolated-component Chromium captures, not screenshots of deployed routes. This packet does not claim a completed pixel comparison or native Figma reinspection.

| Route | Phone 390×844 / Figma 6:214 | Desktop 1440×1000 / Figma 6:19 | TV 1920×1080 / Figma 6:307 |
|---|---|---|---|
| /brands/pof-usa | [render](pof-usa-phone.jpg) | [render](pof-usa-laptop.jpg) | [render](pof-usa-tv.jpg) |
| /brands/hardy-rifles | [render](hardy-rifles-phone.jpg) | [render](hardy-rifles-laptop.jpg) | [render](hardy-rifles-tv.jpg) |
| /brands/archon-firearms | [render](archon-firearms-phone.jpg) | [render](archon-firearms-laptop.jpg) | [render](archon-firearms-tv.jpg) |
| /brands/grayboe-rifle-stocks | [render](grayboe-rifle-stocks-phone.jpg) | [render](grayboe-rifle-stocks-laptop.jpg) | [render](grayboe-rifle-stocks-tv.jpg) |
| /brands | [render](directory-phone.jpg) | [render](directory-laptop.jpg) | [render](directory-tv.jpg) |

## Fresh validation of this rebuild
- npm run install:ci: succeeded, 590 packages; locked Vinext tarball preflight passed. Managed cloud Linux Node24.19.0; existing proxy/network environment unchanged; no credential or registry workaround.
- TypeScript: node node_modules/typescript/bin/tsc --noEmit --incremental false — PASS.
- ESLint: app/brands and app/manufacturers/brand-flares.tsx — 0 errors, 5 img warnings.
- npm run build — PASS, existing classification/chunk warnings.
- node --test --test-reporter=tap tests/brand-film-groups.test.mjs tests/public-image-gallery.test.mjs tests/brand-flares.test.mjs tests/standard-brand-channel.test.mjs — 15 passed, 0 failed.
- [Browser results](results.json): 12 brand/viewport cases, no page overflow, three 16:9 film slots, portrait story slots, four image slots, no video elements/requests or page errors. Last cards reachable by horizontal scrolling and keyboard ArrowRight. Phone menu opens and Escape closes; contact section reachable.
- [Reproducible harness](render-check.mjs), [build](build.log), [lint](lint.log), [typecheck](typecheck.log), [tests](relevant-tests.tap).

## Boundaries and remaining defects
This is NOT exact-baseline acceptance. Home must independently evaluate fidelity and behavior.
- TV rail uses text links instead of approved native icon treatment. Phone Menu is text rather than the approved icon. These are visible fidelity gaps.
- Follow is disabled with an explicit unavailable-preview description; upstream exposes no following API. It is not a completed following journey.
- Browser harness substitutes next/link/navigation, signed-out AccountNavigation and catalogue boundary; uses actual four repository brand configurations. Existing official-channel-media image records are fixture responses, Flares is an explicitly empty fixture. It omits child manufacturer CSS; compiled application build passed but full Next/Vinext route runtime, authenticated D1/Odoo paths, publication/content binding, contact submission, true TV remote spatial navigation and live-media playback are NOT verified.
- No approved-reference screenshots survived earlier scratch loss; Figma links/node IDs above are the reference. Side-by-side image fidelity evidence remains incomplete pending independent reference comparison.
- Video placeholders are not tested real video playback.

## Changed application paths and reusable template
app/brands/brand-follow-preview.tsx
app/brands/brand-page-template.tsx
app/brands/page.tsx
app/brands/brand-media.tsx
app/brands/brands-footer.tsx
app/brands/layout.tsx
app/brands/brands-header.tsx
app/brands/[slug]/page.tsx
app/brands/brands-baseline.css
app/manufacturers/brand-flares.tsx

BrandPageTemplate is the shared reusable renderer; the existing verified founding-brand channel catalogue binds the four signed routes. Future verified/published records can reuse it; no new eligibility rule is introduced.

## Provenance and checkpoint safety
[source-provenance.json](source-provenance.json) records the connector snapshot. 1,836 source/build files exported; 1,832 unchanged upstream file hashes and executable modes verified, four existing modified paths excluded from original-content comparison. Local snapshot omits non-build historical/mobile/ops/prototype assets and all MP4s. The remote candidate tree was derived from the full pinned upstream base tree, overlaying only the ten changed application paths, so all omitted assets remain unchanged remotely.

All seven inherited workflows were inspected before branch update: Cloudflare/Boston/release/soak push triggers target named integration branches, verify push targets codex/** or claude/** (this review branch matches neither); app-journeys/mobile-preview are dispatch-only. No workflow_run/workflow_call/pull_request_target. No PR opened or dispatch invoked. No main/integration mutation, merge or deployment.

Home review must identify exact final branch SHA, pinned Figma version/nodes, observed phone/desktop/TV behavior, defects and PASS/FAIL. Changed application candidates require renewed affected review. Command alone merges/releases/deploys.
