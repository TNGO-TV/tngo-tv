# T1-F: Access and account acceptance tests

Depends on the T1 package stack. Tests cover single-use/concurrent/expired/revoked invitations, URL/body role tampering, gate on/off and cache ordering, legacy identity-header rejection, waitlist throttling, SES queue limits, private feedback, account switching, JSON ZIP and 30-day erasure. New Academy related rows use the same learner scope for export and purge; other learners and the platform owner stay intact.

The migration rehearsal preserves the contiguous historical journal and applies file-based night-run ranges separately, checking collisions/order, populated upgrades, foreign keys and integrity. Historical Version 42/48 tests still apply every SQL; their old no-gap assumption is updated for the owner's assigned 0100–0159 ranges. No workflow was edited.

## Verification
See the final run summary committed here. A complete local verifier run passed type-check, lint, build and 4062 tests (4037 passed, 25 skipped). The final source is 36a0ffed3f969882d41862ddc29561c23e309fe9. The default 120-second type-check deadline expired under shared VPS load; the unchanged verification steps are rerunning with 600-second type/lint/build budgets and a 2400-second test budget. This does not claim a normal-deadline pass. Focused acceptance previously passed 87 tests; the additional export-privacy case passes in the 13-test account suite. These are local provider-fake/SQLite proofs, not live Clerk/SES acceptance.

## Blocked
Live isolated Clerk deletion/signup and authenticated visual acceptance are unavailable; shared-domain erasure and cross-thread success hooks remain pending in #73/#75. Keep Draft until those required journeys are accepted. No production data, secrets, workflow, Odoo customization or deployment was changed.

Public access screenshots are in T1-A; actual HTML email previews are in T1-B. No private screenshot used an identity bypass. Implementation/testing, integration and deployment remain separate: local code/tests present; PRs unmerged; nothing deployed.
