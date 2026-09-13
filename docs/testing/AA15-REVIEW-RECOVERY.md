# AA15 — Private-media review and recovery UI

Clean baseline `2884af7`; third and final checkpoint requested in this task. Site metadata observed active/latest version 78 at task entry. No application fix, deployment or real media action.

**56 passing observations** at 390×900 and 1440×900:

- Four role views: only owner exposes review decisions; viewer lacks private preview.
- Review requires consent and sufficiently detailed notes. Pending/running/retry-wait/blocked/failed technical states prevent approval; rejection still requires manual review confirmation and notes.
- 403/409/503 approval and rejection responses retain notes/confirmation, course/lesson/media/screening versions and identical retry payload. No successful approval/rejection is simulated and attachment remains absent on quarantined rows. Payload equality is not backend idempotency acceptance.
- Pending/retry-wait technical-check errors remain controlled.
- Owner-only connection inspection renders a supplied result; attempted recovery receives a synthetic conflict. Non-owner has no inspection control. No real connection check or recovery occurs.
- Approved-row attachment appears only on draft courses; rejected 403/409/503 attachments do not call the parent. Synthetic private attachment reloads the fixture and calls the parent once, without a publication action.
- Processing/preview errors remain controlled; no video element is mounted after rejected preview.

No uncaught page errors or horizontal overflow observed. Mobile inspection/recovery-conflict screenshot inspected; saved review screenshots record rejected-action retention. The actual CourseMediaPanel and owned/global CSS are bundled by esbuild with keyed course props and fully intercepted APIs. Role visibility is not server authorization; synthetic inspection/attachment is not provider recovery, real review, playback, storage or database persistence. Existing Academy media/moderation handler tests remain separate evidence.

Harness: `scripts/acceptance/academy-aa15.mjs`, shared AA13 panel runner; optional `TNGO_PLAYWRIGHT_MODULE` and `TNGO_EVIDENCE_DIR`. Chromium needed process-sandbox escalation. Full verifier results and hashes are saved in `evidence/AA15/validation.json`. No shared helper/API/migration/schema/dependency/hosting/provider or other-owner changes.

All three checkpoints in this task are now bounded and separately handed over: AA13 covers, AA14 media submission, AA15 review/recovery controls. Real account/inbox UAT, authentic course media, Stripe test lifecycle, actual processing/playback/revocation, physical devices/accessibility and human rights/editorial acceptance remain open. Percentage progress still does not establish exact timecode resume; device approval policy remains a Central Command decision. No release/go-no-go conclusion is inferred.

Next **AA16 consolidated Academy candidate handover**: reconcile AA9–AA15 additions into the current owned matrix and a concise Central Command integration/hosted acceptance package. Preserve the distinction between component and actual handler evidence; identify one next independently executable gap without rerunning unchanged fixtures. Compare current source/live metadata; do not assume local fixes are already in version 78. Save evidence/handoff and commit. Central Command owns combined validation and publication.

Full cloud verifier passed Site identity, typecheck, lint, production build and **49 test files**, with 68 existing lint warnings and zero errors. Final Site metadata recheck reported active/version **79**, up from task-entry version 78. This task did not deploy or integrate the external release; Central Command must reconcile its source.
