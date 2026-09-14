# Studio team permission matrix

Audited against integrated v83 `bde42766c2b89f7dfe8d825784d4ae30fe6948c5`. No accounts, invitations, course enrolments or production memberships were created. The owner clarified that this is a live internal client test without pre-enrolment. The testing script follows that instruction; it does not turn clients into platform owners.

**Sign-in is not a Studio permission.** A verified existing owner binding plus active organization owner membership opens Operations. An active channel membership binds the verified account ID and email to one channel and role. An unassigned client can test entry and denied access, but cannot privately edit a channel simply by signing in. No course enrolment is required for these Studio journeys.

| Journey / exact location | Owner | Channel admin | Channel editor | Channel viewer | Signed-out / unassigned client |
| --- | --- | --- | --- | --- | --- |
| `/studio` overview and navigation | Yes | No | No | No | Sign-in / denied |
| `/studio/homepage` drafts, save/reload and publication controls | Yes; draft-only for this test | No | No | No | Denied |
| `/studio/brands` and `/studio/channel-access` workspace creation | Yes | No | No | No | Denied |
| `/channel-studio` overview and channel switch | Active workspaces | Assigned channels | Assigned channels | Assigned channels | Sign-in / denied |
| Channel Appearance: inspect artwork | Yes | Own channel | Own channel | Own channel | Denied |
| Channel Appearance: upload pending artwork / submit social link | Yes | Own channel | Own channel | No | Denied |
| Artwork/social-link approval or hiding | Yes, exact version | No | No | No | Denied |
| `/studio/intake` owner intake and upload inventory | Yes | No | No | No | Denied |
| Channel Media: reserve/upload private Stream file | Yes | Own channel | Own channel | No | Denied |
| Upload detail/parts/complete/reconcile/cancel | Yes | Own channel uploads | Own initiated upload only | No | Denied |
| Existing-upload rights declaration changes | Yes | Own channel | No | No | Denied |
| `/studio/processing` and recovery pass | Yes | No | No | No | Denied |
| `/studio/media-review` curation and exact-version approval | Yes | No | No | No | Denied |
| Channel private player | Ready eligible media | Own channel | Own channel | Own channel | Denied |
| `/studio/partners` draft records / lifecycle | Yes; draft-only for this test | No | No | No | Denied |
| `/studio/enquiries` personal enquiry data / status | Yes; synthetic local data for mutation | No | No | No | Denied |
| Channel Team: own permission summary | Yes | Yes | Yes | Yes | Denied |
| Add/change team membership | Owner Operations only | No | No | No | Denied |
| Connection management | Yes | Own channel | No | No | Denied |
| Distribution draft / submit | Yes | Own channel | Own channel | No | Denied |
| Distribution owner approval | Yes | No | No | No | Denied |
| Distribution final confirmation | Separate brand-admin stage | Own channel after exact owner approval | No | No | Denied |
| Machine recovery endpoint | Dedicated recovery credential, not a tester role | — | — | — | Denied |

All connection, distribution, publication, importer and provider controls are outside this client test, even when a user's role permits them. Exact media readiness, rights, channel, version and destination gates apply in addition to the table. Private preview is not permission to publish.

## Source and executable evidence

- `app/studio/layout.tsx` and `lib/server/studio.ts`: verified owner binding and active organization owner membership.
- `app/channel-studio/layout.tsx`, `app/brand-studio/layout.tsx`, `lib/server/brand-studio.ts`: verified ID/email plus active channel/workspace; role weights; editor's own-upload restriction in requireBrandMediaUpload.
- `app/api/brand-studio/channels/[slug]/**`: per-action minimum roles; rights mutation uses brand_admin through the upload guard.
- `tests/studio-team-roles.integration.test.mjs`: actual context/request/owner/channel helpers and migrated SQL; owner versus viewer/editor/admin, wrong channel, unassigned client, spoofed headers, changed account ID, suspended member, missing owner binding. Identity context is a controlled local fixture, not a Clerk login receipt.
- No shared authorization helper was modified. Channel Studio's Team label now says Manage connections separately from Team membership (Owner only for all non-owners).

Creation/access UI belongs to Academy & Accounts. Any policy to let previously unassigned clients edit without membership needs Central/Academy design; this task has not introduced that policy or requested pre-enrolment.
