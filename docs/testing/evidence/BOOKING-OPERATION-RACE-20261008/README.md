# Independent booking journal race and correction

The frozen journal fd5e62a (integrated71e11b6) allowed two concurrent reconciliations of the same ambiguous operation to append two confirmed audit/outbox pairs at version4. Native execution occurred once, but the losing UPDATE matched the winner's already-current status/version/claim and manufactured another completion audit. The exact before probe and results are retained. The initial missing test-mock harness error is separately preserved and is not product failure evidence.

The first audit INSERT now additionally requires changes()=1 from this batch's guarded UPDATE. The loser rolls back and reports BOOKING_OPERATION_CHANGED. Lost acknowledgement recovery still checks this request's exact audit ID and payload; post-batch recovery/readback also checks outcome, error and timestamp. The same unchanged probe now yields one confirmed result, one conflict, one completion pair and one native execution. Existing lost-acknowledgement paths remain in the focused suite.

Migration0063 also explicitly rejects a null claim outside prepared status; SQLite CHECK expressions otherwise allow NULL. Shared Drizzle schema, ordered journal and full combined migration rehearsal are updated. No live migration was applied.

The44 focused checks pass. The64-migration fresh/upgrade rehearsal preserves all96 existing fixture tables and37 rows, with matching definitions/Drizzle metadata, zero foreign-key violations and integrity ok. This increments durable booking execution/recovery foundations; native reservation/cancellation composition remains open. Independent after-review and the next combined verifier are separate pending steps.
