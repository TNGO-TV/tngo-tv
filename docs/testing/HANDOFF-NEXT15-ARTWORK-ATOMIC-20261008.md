# Task 2 / Task 4 / Task 6 artwork write integrity — 8 October 2026

Base: b2ae6b0f6b3da4a56293de71446065c60aec11a2 in the existing VPS media continuation branch.

## Observed failures

Eight actual-handler tests initially failed. A losing replacement overwrote a concurrently saved artwork description/revision and returned200. A member or owner revoked after preflight could still mutate. Missing audit insertion could leave persisted artwork changes. Workspace races returned generic500. The upload had no observed-revision requirement. These are concrete failures of the existing exact artwork/review/conflict/authority criteria, not a newly added acceptance gate.

## Correction

- Artwork POST requires FormData expectedVersion. The existing ChannelAppearance uploader sends the loaded slot version or0 for an empty slot.
- Existing slots update only their exact observed revision; empty-slot inserts require continued absence. Every SQL mutation checks the exact active same-company supported workspace plus current owner or stable-account editor/admin membership.
- A unique mutation token binds the durable audit to the exact new artwork revision. An assertion inside the same D1 batch aborts all SQL changes when a write, audit or current authority is missing.
- Owner PATCH now uses the same current-authority and atomic audit assertion, with changes() gating so stale losers cannot manufacture an audit event.
- An identical pending retry is read-only, checks current authority and exact asset/provenance fields, and accepts only the current or immediately prior observed version. A forged future revision is rejected.
- Existing approved artwork history and explicit profile publication semantics remain unchanged. The existing real replacement/review tests still prove that live artwork stays on its approved revision until separate profile publication, and a hide/reapproval does not revive a revoked snapshot.
- Existing artworkRoutes() test helper now loads the new dependency, provides its previously stubbed owner's real synthetic membership, and submits its observed version. No assertion was weakened.

No schema, migration, journal, package version, public design or live data change.

## Verification

- Dedicated artwork regressions:20 passed, no failures/skips. Covers Creator and Business ignored audit/actor/workspace races; concurrent replacement; ignored write; Brand/Creator/Business/Instructor role/private preview/review boundaries; exact pending replay after revocation; private bytes retained independently; unchanged channel identity/publication state.
- Combined focused regressions:115 passed, no failures/skips before the final narrow retry-bound tightening.
- Final source after retry tightening:42 artwork/publication regressions passed;10 artwork mobile/desktop journeys passed; TypeScript passed; changed-file ESLint0 errors/1 pre-existing image warning.
- Full-shell/social/appearance browser run:30 passed at390 and1440 pixels, no browser exceptions; final10 artwork journeys repeat every affected artwork flow after the last source adjustment.
- Full canonical ESLint scope:0 errors/71 existing warnings.
- Root must integrate and run full combined verification. Root owns0057/0058 journal continuity; this branch does not change it.

## Boundaries and retained work

Actual handlers, guards, image validation, SHA-256, migrated SQLite, page/components and stored inert PNG bytes run on the VPS. Identity ingress and initial approved artwork metadata are synthetic. Storage is an in-memory fixture bucket; no real provider or production request was made.

R2 archival and D1 are separate services. If bytes are archived before a losing SQL mutation, that content-addressed object is retained privately; the D1 asset/artwork/audit transaction rolls back. No failed transaction claims a public or durable DB receipt, and this change does not delete originals. This is not a claim of a cross-service transaction or live R2 acceptance.

No automatic identity verification, profile publication or media delivery is introduced. Real Clerk/deployed Vinext/RSC and production provider acceptance remain separate. This checkpoint does not assert completion of all original Task2 criteria.
