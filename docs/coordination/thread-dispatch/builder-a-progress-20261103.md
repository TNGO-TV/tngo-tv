# Builder A progress — 3 November 2026

> Historical record. Figma was retired on 6 Dec 2026 (see docs/handoff/decisions.md). Every Figma instruction, frame reference or Figma check in this file is void.

Active scope: A public layouts, route mapping and cleanup. All A requirements remain OPEN. No push, integration or deployment performed.

## Source and verification gate

Initial inspection was at `b08d1713`; Command advanced the shared checkout to `87c193bd` to register migration 0157. Preserve Command's ledger/review edits and unrelated pycache. Command owns the full verification at `.sites-runtime/home-and-h5p-release-verify-final.log` and subsequent clean-head homepage baseline. No app/lib/scripts/tests/package/migration edits or build/test/check commands have been run by A during this gate. Documentation only has changed.

## Mapping implemented locally

- `docs/figma/page-map.json` and `PAGE-MAP.md` now include Figma page names where saved evidence supports them, inspected public/Shop section order, redirects and the intentional private-profile 404. All 108 page sources are inventoried; none is missing or stale at inspection.
- Connected Figma session `19819e75-5e6c-4b90-a3b7-ca72be85fcab` read Shop, Brands, Watch, News and homepage typography without editing Figma.
- Shop inspected frames remain under section `229:2900`, FOR OWNER APPROVAL. No approval inferred. Existing Shop validation checks fonts/components and old browser behavior; it does not establish current strict pixel acceptance.
- Exact Brands masters and siblings now map to `/brands` 54:53 / 54:2 / 54:99, brand template 55:306 / 55:14 / 55:554, creator channel 55:430 / 55:160 / 55:700. Business siblings 55:492 / 55:233 / 55:773 are recorded as unverified. Device sibling presence is not new owner approval.
- News review references 50:146 / 50:97 / 75:4779 mapped without approval inference. Old article frames were inspected but not substituted for an approved master.
- Current Watch desktop/TV 82:13101 / 82:13426 and player 82:13581 / 82:13791 mapped. Phone 6:155 and 6:437 are inside Archive `189:9284`; do not silently substitute them. Current phone reference remains missing.

Evidence: `docs/testing/evidence/BUILDER-A-20261103/` (connected read JSONs and initial route inventory). Mapping work remains partial: many route associations and section orders still need inspection, and approvals and strict checks remain open.

## Cleanup findings

- `/viewers/[slug]` deliberately always returns 404 because personal profiles are private. `public-profile-boundaries` and personal-profile acceptance tests rely on this boundary. Preserve it; this is not obsolete product UI.
- `/creators/example` redirects to `/creators` and is explicitly covered by creator-signup tests. `/manufacturers` is a compatibility redirect to `/brands`. Do not delete as an unreferenced notFound stub.
- `/brands` currently obtains real brand media/logo records and only renders a heading when no brands exist; `BrandCarousel` returns null for empty input. Reconcile the directory with current placeholder-only/no-hide orders during approved layout work. Existing brand detail tests already enforce placeholder-only media.
- Watch's deferred Flares anchor intentionally defers records, then renders placeholders when empty or on error; do not mistake helper null returns or deferred loading for deleted sections without assessing the behavior.

## Additional route preparation

- `/legal`, `/search`, `/advertise`, `/shooting-sports` now associate existing 228:* frames from `remaining-page-inventory.json`, explicitly FOR OWNER APPROVAL with null approval. This adds missing associations without authorizing implementation.
- Both homepage Flare links use `?format=flares`, but `/watch` reads `tab`, not `format`. Prepared `.sites-runtime/builder-a-pending/home-flares-route.patch` for `?tab=flares#watch-flares`. It remains unapplied while the source gate is held. This is a functional stale-link correction without layout changes.

## Homepage preparation

Pending CSS is outside tracked source at `.sites-runtime/builder-a-pending/home-placeholder-typography.css`; it has NOT been applied or tested. After Command releases the source gate, inspect/apply only the justified homepage-scoped rules, then compare captures against baseline. No shared globals edits are needed for this candidate.

Connected desktop frame 77:457 confirms IMAGE chip: 12px Bold, 16px text box, 1.2px tracking, padding 5px/10px, total 64×26. General captions are 14px Medium, 20px text box, zero tracking. **The inspected side captions are also 14px Medium / 20px**, differing from the earlier suggestion of 12px Bold / 16px. Preserve the exact observed frame data in `home-news-typography-inspection.json`; follow-up device read confirms phone side captions are 12px Bold / 16px with 1.2px tracking, while TV matches desktop 14px Medium / 20px with zero tracking. The candidate patch now scopes the smaller side style to phone only. See `home-news-device-typography.json`. Canonical label wording differs from frame labels and must remain canonical; sponsor lockup remains owner-authorized. Never change reference images or thresholds to obtain PASS.

Implemented: documentation mapping and read-only evidence. Tested: no new acceptance run (shared gate). Reviewed/integrated/deployed: no new A milestone. Next: finish independent mapping while gate runs, then homepage scoped typography/annotations and strict comparison once Command explicitly releases source/build ownership.

## Geometry implementation dependency

The current checker requires one DOM element for every visible reference node, including text and component internals; no homepage `data-figma-node` annotations exist in the inspected homepage view, public shell, Placecard or calendar UI. Placecard currently draws its chip/caption through `::before`/`::after`, so those reference TEXT/frame nodes cannot each receive a DOM attribute without a real component change. Placecard and the public shell are shared with Academy/public pages. Coordinate any such shared component change with Command/B; do not add screenshot overlays, injected checker-only mappings or fabricated bounding boxes. Device frame IDs differ at each width, which also needs an ordinary responsive annotation implementation. The small CSS candidate addresses typography only and cannot satisfy full geometry acceptance by itself.


## Source gate released — local implementation now pending verification

Command explicitly released the gate after the 87c193bd full verification passed all 1,855 tests. A has now applied the homepage typography and Flare URL correction. A added responsive annotations on the real homepage root, header, top-level sections, footer and bottom navigation. No geometry values are assigned or faked; the normal client lifecycle picks the corresponding device ID and excludes elements without client rects. A also added opt-in real caption/chip elements to shared Placecard; only the homepage intro slot opts in initially. Tags still come from the existing canonical CSS selectors, captions from `mediaPlaceholder`; published media behavior and non-opted-in slots are unchanged. Many internal node annotations remain open.

Source files: `app/homepage-view.tsx`, `app/home-sections/home-approved.css`, `app/home-sections/placecard.tsx`, `app/home-sections/figma-node.ts`, `app/home-sections/responsive-figma-nodes.tsx`, `app/home-sections/home-news-section.tsx`, `app/editorial/public-shell.tsx`, `app/editorial/tv-navigation.tsx`, `app/editorial/home-bottom-nav.tsx`, `app/calendar/calendar-ui.tsx`. New test `tests/home-responsive-figma.test.mjs` checks device transitions, hidden-node exclusion and cleanup; it has not yet run. No commit/push yet.

**Verification slot requested from Command:** A is ready for a focused run of `tests/home-responsive-figma.test.mjs`, `tests/media-placeholders.test.mjs`, `tests/public-page-states.test.mjs`, `tests/news-pages.test.mjs` plus typecheck/lint, then one production build/full verification and strict homepage capture in the assigned serial slot. No build/test/browser command has been started by A. Please coordinate with B and announce the slot before A runs it. The current source is not claimed accepted or ready for integration.


## Focused verification result

A ran only the focused Node tests after the shared suite finished (no production build or browser started): **48 passed, zero failed/skipped/todo**. Log: `docs/testing/evidence/BUILDER-A-20261103/focused-tests.log`. This includes the new responsive-device/hidden-node/cleanup test and existing media-placeholder, public-page-state and News tests. Typecheck is running serially at `.sites-runtime/builder-a-pending/typecheck.log`. Full verification and strict visual acceptance remain unrun for these A edits.

Additional real-node annotations cover header wordmark, menu/tab labels, search SVG, sign-in/join buttons and label spans, plus hero copy and intro text. Existing non-home headers retain their original label markup when no annotation IDs are supplied. The intro media now has real caption/chip/text boxes; all labels remain canonical. Current source still has many unannotated internal reference nodes, no geometry/PASS claim.

Owner's 3 November Academy approval clarification is preserved in the page-map `approvalPolicies.academy` and per-route `designApproval` entries for explicitly listed frames. Null page-level checker approval is not silently changed for entire route triples without corresponding evidence. Exact H5P release binding is recorded RESOLVED and does not imply visual acceptance.


## Local checkpoint ready for serial build/visual slot

Focused tests: 48 PASS. Typecheck: PASS. Scoped lint: zero errors, five existing image warnings plus one notice that CSS is outside ESLint configuration. Evidence manifest and source hashes: `docs/testing/evidence/BUILDER-A-20261103/verification.json`. A will commit only its listed source, mapping and evidence files. Production build/full suite and strict Figma for this source remain pending. No integration push/deployment. A continues implementation after this checkpoint; every A requirement remains OPEN.


**Exact source checkpoint: `92070236`** (25 A-owned files only). Full verification/build/browser slot still requested from Command; do not treat the checkpoint as A completion. Focused tests, typecheck and lint ran serially; no build/browser command was launched by A. Shared Command docs committed concurrently as `0519447d` were preserved. Git's missing author identity was handled with per-command existing Codex identity, without changing global/repository Git configuration.


## Additive missing Watch phone design

Created candidate `288:524` (390×1990.597...) in section `288:523` FOR OWNER APPROVAL on 06 Watch & Player. Existing/current desktop and TV plus Archive were preserved. Built only from permitted local 60:2 instances and TNGO styles/variables; no published TNGO library or Code Connect file was available. Full-width 350px tiles maintain 16:9 / 9:16 / 4:5 with canonical captions and tags. Phone header/bottom bar are device-native; Watch is active. Editable validation: 27 instances, 28 styled Plus Jakarta Sans text nodes, no scaled instances, only the existing TNGO wordmark has an image fill. Composition screenshot inspected with no clipping/overlap or half tiles. Evidence `watch-phone-candidate.json` and `watch-phone-candidate.png` in A evidence folder. Map now associates the phone candidate but keeps approval null and acceptance OPEN. No Watch application source was changed to follow this unapproved candidate.
