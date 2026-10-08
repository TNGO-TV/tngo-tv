# Brand and Creator technical acceptance

Decision: Task3 Brand and Task4 Creator are technically accepted against every original criterion. Deployment/provider acceptance remains separate.

Integrated revision: 9ff5c7ded4a5d93b05add3778e86eb4a1eae227a

New integrated reruns:20 Brand,5 capacity and6 Creator journeys; zero failures. Full combined baseline:c471582,1539passed/10skipped/0failed.

## Complete Brand’s four video sections and Premium 12+12 placements

1. YES - Preserve four approved primary video sections, pairing distinct Featured/Product collections within their approved section as needed.

Both actual browser viewports prove Featured (independent Featured/Product rails), Instructional, User Experiences and Flares in that order.

Evidence: scripts/acceptance/brand-video-library.mjs, tests/brand-video-shelves.test.mjs

2. YES - Premium supports12featured plus12product placements from server-owned capacity; standard defaults remain explicit; client flags cannot elevate limits.

Actual owner saves persist Premium12+12; client Premium flags and cross-company/non-owner requests reject. Existing Standard3+3 is explicitly labelled an unconfirmed fallback, satisfying the original explicit-default criterion without choosing a new tier.

Evidence: tests/brand-capabilities.integration.test.mjs, tests/brand-video-library.test.mjs, scripts/acceptance/brand-capacity-browser.mjs

3. YES - Owner configuration is versioned/audited; save/publication/downgrade races preserve tenant boundaries and historical selections; controls and public player work end-to-end.

Version/audit failure rollback, revoked-owner write, capability-change race, downgrade retaining historical shelves, CAS/retry and scoped selection tests pass. Actual local video advances, pauses, closes with Escape and returns focus at390/1440.

Evidence: tests/brand-capabilities.integration.test.mjs, tests/brand-video-library.test.mjs, scripts/acceptance/brand-video-library.mjs

Failed criterion/function: none within the original technical task.

## Complete standardised Creator pages and publishing

1. YES - Existing approved Creator identity, channel scope and shared template determine editable and public data.

Existing Creator identity and channel/template kind remain server-bound. Scoped profile save/review plus owner/origin and editor/member boundaries are exercised; the template editor is shared.

Evidence: tests/creator-public-profiles.test.mjs, tests/creator-media-publications.test.mjs, scripts/acceptance/page-template-workspaces.mjs

2. YES - Draft/save/review/publish/withdraw use exact approved artwork/content revisions; unknown or unpublished slugs404; example structure preserved.

Exact approved profile artwork/content and immutable released revision are used. Later drafts stay private. Unknown/unpublished identities return no projection. Publish/stale withdrawal/explicit withdrawal preserve or revoke the exact snapshot.

Evidence: tests/creator-public-profiles.test.mjs, tests/creator-media-publications.test.mjs, scripts/acceptance/creator-release-browser.mjs

3. YES - No automatic verification or release; public DTO excludes private emails/keys/drafts; creator/editor/owner and revocation/conflict tests plus live-like journey pass.

No automatic release: provider-only readiness rejects publication. Private recipients/keys/drafts are excluded; exact owner/origin, rights/custody revocation, CAS and real-handler browser release/player/caption eligibility pass.

Evidence: tests/creator-public-profiles.test.mjs, tests/creator-media-publications.test.mjs, scripts/acceptance/creator-release-browser.mjs, tests/public-flares.test.mjs

Failed criterion/function: none within the original technical task.

Task2 remains open on the separate Creator/Business social-link trigger failure. Media is implementing0058 after its parent-shell privacy fix passed16 actual browser journeys. No Academy homepage/category changes or live activation are included.
