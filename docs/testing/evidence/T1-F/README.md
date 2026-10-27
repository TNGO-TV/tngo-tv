# T1-F: Access and account acceptance tests

Depends on the T1 package stack. Tests cover single-use/concurrent/expired/revoked invitations, URL/body role tampering, gate on/off and cache ordering, legacy identity-header rejection, waitlist throttling, SES queue limits, private feedback, account switching, JSON ZIP and 30-day erasure. New Academy related rows use the same learner scope for export and purge; other learners and the platform owner stay intact.

The migration rehearsal preserves the contiguous historical journal and applies file-based night-run ranges separately, checking collisions/order, populated upgrades, foreign keys and integrity. Historical Version 42/48 tests still apply every SQL; their old no-gap assumption is updated for the owner's assigned 0100–0159 ranges. No workflow was edited.

## Verification
Final source: `36a0ffed3f969882d41862ddc29561c23e309fe9`, Node 22.23.4. Type-check, lint and production build passed using the unchanged `cloud-verify.mjs` steps with 600-second local budgets. The complete suite then passed separately: **4065 tests, 4040 passed, 0 failures, 25 skipped**. Command: `NODE_OPTIONS=--max-old-space-size=6144 node --test --test-concurrency=8 tests/*.test.mjs`. See [machine-readable evidence and screenshot manifest](verification.json).

The stock 120-second type-check deadline expired under shared VPS load. The combined extended run was terminated during tests; its incomplete tests are not counted as success. The separate full-suite exit status is zero. No normal-deadline or CI success is claimed. The 25 inherited optional skips include protected-filesystem fixtures and unavailable ffmpeg. The final-source focused suite passed 87 tests with no skips; the separate combined-migration rehearsal also passed (88 focused checks total). The 13-test account suite independently passed the added internal-actor/secret export exclusion case. These are local SQLite/provider-fake proofs, not live Clerk/SES acceptance.

## Blocked
Live isolated Clerk deletion/signup and authenticated visual acceptance are unavailable; shared-domain erasure and cross-thread success hooks remain pending in #73/#75. Keep Draft until those required journeys are accepted. No production data, secrets, workflow, Odoo customization or deployment was changed.

Public access screenshots are in T1-A; actual HTML email previews are in T1-B. No private screenshot used an identity bypass. Implementation/testing, integration and deployment remain separate: local code/tests present; PRs unmerged; nothing deployed.
