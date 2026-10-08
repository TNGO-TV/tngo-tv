# Creator exact release checkpoint — 2026-10-08

## Delivered behavior
Owners can release an exact approved Creator submission as a film or eligible portrait Flares video, optionally grouping films under a reviewed series title. Submission approval and verified public identity remain separate gates. A stale release action returns 409 and preserves the owner's inputs until refresh. Explicit withdrawal removes public film, caption and playback access.

Public Creator pages render approved immutable film/series snapshots and Flares. Permanent watch pages resolve Creator links, signed playback and reviewed captions. Unknown/unpublished profiles and unreleased media remain unavailable. Existing Brand watch/player defaults and the four primary Brand sections are unchanged.

## Persistence and boundaries
Migration 0055_creator_media_publications.sql binds publication to the immutable submission revision/hash, media/rights fingerprint and exact official media release version. Publishing checks current owner access, verified active Creator identity, active workspace, current published profile, reviewed submission and current custody/rights inside the same transaction. The final sentinel requires the exact publication, media version and audit receipt; revoked access or missing audit rolls everything back. Records are withdrawn rather than deleted.

Public DTOs contain approved presentation fields and scoped local endpoints only. Provider asset IDs, fingerprints, storage handles, actor email, draft notes, tokens and raw caption content are excluded. Captions are exposed separately through an eligibility-checked VTT endpoint.

## Verification
- 139 focused tests passed: creator-media-publications, creator-submissions.integration, creator-submissions-ui, public-watch-film, public-watch-page and public-profile-boundaries.
- 23 existing shared-player regression tests passed: academy-course-video.integration, academy-resume-client and short-form-discovery-api.
- Final TypeScript passed; focused lint has zero errors and seven image warnings (normal existing image pattern).
- VPS production build passed. Build classification warnings are retained in the log.
- Browser acceptance used the actual React release panel, actual API handlers/services and migrated in-memory SQLite. Publish succeeded; stale withdrawal returned 409; refresh and explicit withdrawal succeeded; playback/captions changed from 200 to 404 without an additional signing call.
- Actual public Creator components rendered at 1440 and 390 pixels without horizontal overflow or page errors; the mobile screenshot was visually inspected.
- Provider signing was stubbed at the boundary. No real provider playback decoding, media upload or deployed environment was tested.
- Initial SQL placeholder and newline-serialization defects were caught by actual SQLite tests and corrected before these passing runs.

## Integration
The parent owns db/schema.ts and the migration journal. Add migration 0055 after the reserved 0054 Business migration. The exact SQL and suggested Drizzle declaration are in CREATOR-RELEASE-SCHEMA-APPENDIX.md. No schema/journal edit is included in this lane.
One line in app/brand-studio/page.tsx adds creatorChannel to CreatorSubmissions; preserve the parent's nearby Business appearance editor changes when integrating.
The shared custody predicate is reused from creator-submissions.ts. Recheck it against the media lane's 0050 receipt/retention changes when integrating.
No live migration or deployment occurred. The global cross-brand Flares feed remains Brand-only; this checkpoint adds real Creator-local Flares and permanent watch routes.

Evidence log copies normalize trailing whitespace only; original outputs remain in work/.
