# Current decision update

Brand and Creator are accepted. The historical Creator social-link reopening below was resolved by migration0058 and reviewed public rendering; atomic artwork and appearance fixes also pass. The authoritative current decisions and every original criterion are in TECHNICAL-ACCEPTANCE-TEMPLATES-CREATOR-BUSINESS-20261008.json and NEXT15-ACCEPTANCE-MATRIX-20261008.json. The earlier failure record below is retained as history, not the current status.

# Brand and Creator technical acceptance

Current decision: Brand accepted; Creator reopened for the newly reproduced social-link persistence/public-render defect. Prior release and browser evidence remains valid.

## Complete Brand’s four video sections and Premium 12+12 placements

Technical acceptance: YES

1. YES - Preserve four approved primary video sections, pairing distinct Featured/Product collections within their approved section as needed.

Both actual browser viewports prove Featured (independent Featured/Product rails), Instructional, User Experiences and Flares in that order.

Evidence: scripts/acceptance/brand-video-library.mjs, tests/brand-video-shelves.test.mjs

Failed function: none

2. YES - Premium supports12featured plus12product placements from server-owned capacity; standard defaults remain explicit; client flags cannot elevate limits.

Actual owner saves persist Premium12+12; client Premium flags and cross-company/non-owner requests reject. Existing Standard3+3 is explicitly labelled an unconfirmed fallback, satisfying the original explicit-default criterion without choosing a new tier.

Evidence: tests/brand-capabilities.integration.test.mjs, tests/brand-video-library.test.mjs, scripts/acceptance/brand-capacity-browser.mjs

Failed function: none

3. YES - Owner configuration is versioned/audited; save/publication/downgrade races preserve tenant boundaries and historical selections; controls and public player work end-to-end.

Version/audit failure rollback, revoked-owner write, capability-change race, downgrade retaining historical shelves, CAS/retry and scoped selection tests pass. Actual local video advances, pauses, closes with Escape and returns focus at390/1440.

Evidence: tests/brand-capabilities.integration.test.mjs, tests/brand-video-library.test.mjs, scripts/acceptance/brand-video-library.mjs

Failed function: none

Remaining technical functions: none

Separate and not claimed. No next15 production deployment. Identity-provider ingress is synthetic; real provider/CDN playback and deployed session acceptance remain release checks, not new implementation criteria.

## Complete standardised Creator pages and publishing

Technical acceptance: NO

1. NO - Existing approved Creator identity, channel scope and shared template determine editable and public data.

Existing identity/profile and release functions pass. New full-control audit proves offered Creator social links fail persistence and are absent from the public page; that functional path remains incomplete.

Evidence: tests/creator-public-profiles.test.mjs, tests/creator-media-publications.test.mjs, scripts/acceptance/page-template-workspaces.mjs

Failed function: channel_social_links tenant trigger; GET/api/v1/channels/[slug]/social-links; app/creators/[slug]/page.tsx

2. YES - Draft/save/review/publish/withdraw use exact approved artwork/content revisions; unknown or unpublished slugs404; example structure preserved.

Exact approved profile artwork/content and immutable released revision are used. Later drafts stay private. Unknown/unpublished identities return no projection. Publish/stale withdrawal/explicit withdrawal preserve or revoke the exact snapshot.

Evidence: tests/creator-public-profiles.test.mjs, tests/creator-media-publications.test.mjs, scripts/acceptance/creator-release-browser.mjs

Failed function: none

3. YES - No automatic verification or release; public DTO excludes private emails/keys/drafts; creator/editor/owner and revocation/conflict tests plus live-like journey pass.

No automatic release: provider-only readiness rejects publication. Private recipients/keys/drafts are excluded; exact owner/origin, rights/custody revocation, CAS and real-handler browser release/player/caption eligibility pass.

Evidence: tests/creator-public-profiles.test.mjs, tests/creator-media-publications.test.mjs, scripts/acceptance/creator-release-browser.mjs, tests/public-flares.test.mjs

Failed function: none

Remaining technical functions: Creator social links cannot be saved due0024 tenant trigger and are not rendered by current public API/page. Media correction0058 and public projection is in progress.

Separate and not claimed. No next15 production deployment. Identity-provider ingress is synthetic; real provider/CDN playback and deployed session acceptance remain release checks, not new implementation criteria.

Superseding finding: {"recordedAt": "2026-10-08T09:59:13.701230+00:00", "previousDecisionCommit": "468bc6f", "taskId": 4, "reason": "Creator social links cannot be saved due0024 tenant trigger and are not rendered by current public API/page. Media correction0058 and public projection is in progress.", "owner": "Media", "nextStep": "Integrate0058 and exact reviewed public social projection, then retest before reaccepting."}
