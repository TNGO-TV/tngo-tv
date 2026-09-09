# Private Academy media architecture

Implemented source, 9 September 2026. No provider credentials were changed, no actual trailer files were uploaded, and the hosted Site has not been updated by this work.

## Working path

Course Studio's Uploads area now creates real private trailer/lesson upload reservations. The authenticated editor chooses an exact course/lesson, declares video and music rights, and transfers directly to Stream using the existing resumable transport library. Transfer retries stay with the same reservation while the page remains open; a refresh does not falsely claim resumable file identity. The API never routes these files into public official-channel media.

Migration `0028_academy_media.sql` adds dedicated course-media records. The database reservation precedes the provider call. An idempotency key belongs to the verified account and exact request details. A changed request cannot reuse it. If provider creation is ambiguous, the reservation remains provisioning rather than automatically creating another potentially billable upload. Such a reservation needs owner investigation; automated provider-creation recovery is not claimed complete.

Processing checks verify the provider UID, TNGO asset metadata and signed-URL requirement. Ready files become quarantined. The existing authenticated recovery pass additionally checks at most three course uploads concurrently, rotating by last check time, so processing does not depend on a browser remaining open. Provider errors can mark an upload failed. Recovery never approves, attaches or publishes media.

Owners can open private previews and explicitly approve or reject a quarantined video with review notes. The endpoint requires the existing explicit owner identity and a current active owner grant. Database triggers also enforce owner review and preserve media identity and final review decisions. Automated content classification is not connected; the interface states that review is manual.

An approved video can be attached only to its original draft course and, for a lesson, its original lesson. The provider is checked again. Course and lesson versions gate the transaction, and stale claims leave attachments unchanged. Assets become ready, video lessons become ready, and a trailer binds to the course's trailer field. These changes do not publish the course. Trailer assignments are frozen outside draft and included in review snapshots; lesson asset IDs already participate in those snapshots.

## Playback and progress

Public trailer playback first checks the published course. Lesson playback reuses the full learner-course authorization handler: verified account, matching enrollment, free or valid paid-test entitlement, approved instructor, published course and approved lesson revisions. A guessed lesson ID cannot bypass that gate.

The shared playback service additionally requires the exact approved course-media record, matching attached asset, ready media and signed policy. It checks current provider identity/privacy before generating a scoped Stream token. Tokens and media details are not embedded in course-list payloads. Responses are non-cacheable.

The shared browser player uses native HLS where supported and the existing HLS library otherwise. It requests playback on demand and destroys stale players on navigation. Reloading playback preserves the current position where the media supports it. Existing scoped token expiry is two hours; newly denied access stops new token issuance but does not instantly invalidate an already issued token. Immediate emergency provider revocation and shorter seamless token renewal remain work to finish before making an immediate-takedown guarantee.

Video progress controls become available after media loads and use the existing versioned progress API. They record learner-reported progress, not independently verified attendance or certification. Paid-test courses returned by the authorized library query now have the same Start/Continue entry point; the backend still checks entitlement on entry and playback.

## Verification and remaining integrations

Tests execute the upload/review/attachment SQL against the actual migrated schema, including idempotent reservation, wrong destination, privacy mismatch, quarantine, owner-only review, stale attachment rollback and lesson binding. Playback tests check both the enrollment boundary and approved-media/provider checks before minting tokens. Actual provider calls are mocked in these tests; full browser/provider acceptance remains pending.

Course cover upload, automated moderation, creator application billing and bot mitigation remain separate unfinished integrations. Do not infer that these were activated by the media pipeline. Existing Stream environment settings are required for provider calls. The current provider upload policy targets `tngotv.com`; a successful local build is not proof of localhost Stream playback. Original-master retention also needs the planned independent archive decision: a Stream upload is not an independently verified R2 master archive.
