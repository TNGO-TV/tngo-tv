# Brand onboarding and permanent film pages

Checkpoint: BRAND-PROFILES. Central Command continuation authorised by the owner. Three fresh subagents implemented/reviewed profile persistence, Studio interaction, and public film eligibility; Central integrated shared public routes and release checks.

## Implemented

- One database-backed public profile per manufacturer. Brand editors save private drafts; only an owner explicitly publishes or withdraws. Saved draft edits retain the approved public text. No per-brand layout, theme or source registration.
- Required artwork is driven by the shared specification: light-surface logo, landscape hero and portrait mobile hero. Public delivery uses exact approved asset identities from the existing private R2 archive. Replacing or revoking artwork included in a publication hides that profile until review and republication; a newly added optional draft is not exposed.
- Profile publication records an explicit owner-approved authorship disclosure and checks profile/channel/artwork revisions atomically. Contact recipient emails remain server-side in public journeys. Original founding profiles remain available until deliberately replaced or withdrawn.
- Discovery, channel pages, media, socials, contact, film pages and token issuance use the approved public profile resolver. Directory discovery uses four queries for thirty fixture brands, rather than per-brand queries.
- New approved brands enter the existing editorial review desk with the standard Official films section and approved channel artwork. This does not release films: media rights, release approval and signed playback remain independent gates.
- Eligible approved films have permanent `/watch/films/[itemId]` pages, canonical/social metadata, a poster, player recovery and links back to their channel. No signed playback credentials appear in page metadata. Private/withdrawn records are denied.
- Brand Studio includes the profile form, private contact routes, required artwork readiness, explicit owner publication/withdrawal and stale-version recovery retaining unsaved input. Public setup guide describes this workflow and exact artwork specifications.

## Evidence and limits

Evidence directory: `docs/testing/evidence/BRAND-PROFILES/`.

- Real local SQLite migrations/queries test new-brand publication, competing edits, withdrawal, revocation, draft isolation, contact privacy, thirty-brand discovery, editorial review and artwork delivery. Fixture identities and content are not production brands.
- Browser fixtures exercise the actual profile component at 390/1440px, including explicit publication, no automatic publication, required artwork, viewer restrictions, stale draft preservation and overflow.
- Browser fixtures exercise the actual film page/player at 390/1440px: permanent reload, approved poster, unavailable-playback retry, local video playback and channel links. Manifest/eligibility are intercepted; native player branch uses local MP4. This is not a hosted HLS/provider test.
- Existing global review `noindex` remains. Permanent URLs and metadata are an SEO foundation, not evidence of Google indexing. Video structured data, video sitemap, Search Console and search-launch policy remain separate follow-up work.
- No real brand invitations, profile approvals, uploads, mail sends, billing activation or provider changes were performed by this task. Hosted account-holder onboarding and genuine signed playback remain acceptance work with real approved assets.

## Verification and release

Combined verifier passed: Site identity, type-check, lint (zero errors; 64 warnings), production build and all 78 test files. See `verification.json`, `browser.json` and `watch-browser.json` in the evidence directory. Source is based on v93 receipt commit `2d5b4ca`; publication is recorded separately in `deployment.json` after successful release. Existing Site, DB, BUCKET, provider boundaries and test-only Stripe are preserved.

Next checkpoint: account-holder acceptance of one real invited brand with approved artwork and content; then the explicit SEO launch package (indexing policy, truthful VideoObject metadata, crawlable artwork and video sitemap).
