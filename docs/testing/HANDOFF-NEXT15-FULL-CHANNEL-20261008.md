# Full Channel Studio boundary checkpoint — 8 October 2026

Continues original Task 2 beyond the prior profile/component fixture. Source parent: 8186163f773ec74af01b8c983ef12e681407eda3 in the same isolated VPS lane.

The actual full Channel Studio page retained protected media and form fields when a mutation or background refresh returned 401/403. A fresh viewer-role response was also overridden by its old session editor role. The mobile navigation inherited a wrapping flex layout and extended to x644 in a 390px viewport. Desktop artwork previews exceeded their existing grid columns.

Changes in app/brand-studio/page.tsx:
- Preserve request status and invalidate the entire protected workspace on actual authorization loss, including background polling.
- Clear session/channel data, private form fields, entered secrets and retry-visible state; require a fresh authorized session before reopening.
- Discard stale channel and mutation completions after channel/authority changes. A late successful mutation cannot restore controls or a success message after sign-out.
- Reconcile the current role from the actual scoped channel response.
- Preserve drafts and loaded private data for transient failures when authority has not been lost.

Changes in app/brand-studio/studio-portal.css:
- Keep the existing mobile channel picker above the existing three-column navigation.
- Constrain supplied artwork previews to their existing grid columns.

Evidence: docs/testing/evidence/NEXT15-FULL-CHANNEL-20261008.
- 16 actual full-shell Chromium journeys passed at 390 and 1440 pixels, 0 browser errors. Includes actual ChannelStudioLayout and BrandStudioLayout guards, full BrandStudioPage, real session/channel/artwork/social handlers, migrated SQLite, signed-out/member/owner/editor/viewer, unknown requested channel, actual persisted membership revocation, background polling, delayed authorized reads, delayed successful mutation after sign-out, explicit retry, 503/409 draft preservation, keyboard navigation and desktop/mobile overflow checks.
- 78 focused Node tests passed, 0 failed/skipped, covering existing channel/studio/schema/profile/template regressions.
- Type-check passed. Canonical lint passed, 0 errors / 71 existing warnings. git diff --check passed.
- Actual mobile screenshot visually inspected.
- No live changes or provider calls. No schema changes in this checkpoint.

Boundary: verified identity ingress and prerequisite provider/artwork records are synthetic; native HTTP and a native-anchor Next Link shim replace Next/RSC hosting. Server layout functions are executed, but real Clerk propagation and deployed RSC navigation are not claimed. Active upload listing/asset download endpoints outside these journeys return404 in the synthetic host. This acceptance covers the specific full-shell behavior, not every upload/provider function.

Newly reproduced independent gap: Creator/Business social-link POST is currently offered by the shared UI but migration0024 restricts channel_social_links to manufacturers and the TNGo Originals platform channel, producing500 for the valid Creator fixture. The source authority/privacy correction does not hide that gap. Root reserved0058_channel_social_template_scope.sql for the next increment; preserve exact tenant/workspace checks and review requirements. No claim that this offered feature is complete until that migration and actual route/browser regressions pass.

Root owns integration, journal/schema/rehearsal updates, full canonical verification and release.
