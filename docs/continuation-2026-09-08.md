# TNGO continuation receipt — 2026-09-08

## Verified current state

- Host: `dev.ammosync.co.za`; checkout: `/srv/ammosync/workspaces/tngo-tv-current`.
- HEAD: `1d8254982bac2306ab61baa6f919f2a695041a6a`; initial working tree clean.
- Git tree: `1086b268910bd1a4cb76df7e6077447689ff05b5`, matching both provenance receipts. Native Sites history has a different commit identity; no history was replaced.
- Read-only Sites inspection confirmed existing project `appgprj_6a8c3d1418188191a3467d4d3b44d2b5` is active, latest saved version 54, live URL `https://tngotv.com`.
- Hosting identity and D1 `DB` / R2 `BUCKET` preserved. Node is v22.22.1 and dependencies already exist.

## Recovery evidence and completed work

Read AGENTS.md, cloud-development.md, the resume prompt, both TNGO provenance receipts, and TNGO handover sections. Streamed only the specified original-task JSONL member from Task-history.zip; selected recent user/assistant messages without restoring app databases or changing the ZIP.

Original-task history establishes:

- September 5, 20:11 UTC: Version 53 completed Broadcast Studio and social-profile management.
- September 5, 20:51–20:56 UTC: Version 54 repaired the audit constraint; the subsequent check confirmed YouTube, Instagram and X links. Do not repeat initialization or the completed social feature release.
- Cloud development, validation and deployment had already been demonstrated; do not repeat migration or create another implementation task.
- September 5, 21:19 UTC: the proposed next acceptance milestone was an Academy pilot with protected lessons, test purchase, progress and access revocation. This was a recommendation, not an owner-selected implementation milestone.
- September 5, 21:22 UTC onward: the owner paused to consider site structure and requested infrastructure options, including autonomy, AWS alternatives, HD/4K and broadcast software. The outline and PDF were delivered, followed by completed Hetzner, Firebase and Datadog reviews. The owner reported approval for $100k Datadog credits; account terms and activation were not verified here.

## Unfinished work and pending choice

No single next implementation milestone was selected in the recovered recent history. Asked the owner to choose Academy pilot, site structure, or backend reliability/monitoring. No speculative feature changes were made.

The concrete proposed Academy deliverable is one protected test course from approved instructor submission through learner test purchase, playback, resumed progress and refund/access revocation. Current source still explicitly renders “Protected playback is not configured” in `app/academy/learn/[courseId]/learner-course-experience.tsx`. Authentic approved course material and hosted integration acceptance remain dependencies.

Live/scheduled broadcasts and simulcast remain unactivated according to the recovered history. Infrastructure provider selection, paid services, monitoring rollout and any publication need applicable current authorization. Historical approvals are reference material only.

## Validation and boundaries

The provenance receipt records 168 passing tests, type-check, lint and production build on this exact tree. That is a prior verified result, not a new test run. No application source changed during recovery, so the complete suite was not redundantly rerun. Run `node scripts/cloud-verify.mjs` after implementation changes.

Only this continuation receipt was added. No deployment, database migration, media import, publication, broadcast, billing, domain, access-policy or credential change occurred. Preserve authentic media, official/editorial separation, private imports, Drive exclusions and Stripe test-only operation.


## Owner-selected continuation and implementation

Later in this task, the owner selected backend first, then homepage/content categories. Launch scope: South Africa and international audiences; on-demand films and courses first, live channels later.

Implemented:

- Bounded recovery of already-submitted Stream jobs, with a durable lease, six-failure review stop, retry backoff, provider identity checks and signed-playback checks. No new encoding allocation or automatic release.
- Atomic recovery guards against stale submission attempts, cancelled uploads and withdrawn media.
- Owner-only processing health page and API, plus a dedicated-token machine endpoint and cloud-compatible runner. No schedule or credential was activated.
- Generated migration 0026 and matching Drizzle metadata for recovery checks and run heartbeat. Historical migrations remain unchanged.
- Homepage category navigation, available official channels before planned programming, and separated brand-facing information. Authentic assets and editorial/source labels preserved.
- Infrastructure plan in `docs/backend-infrastructure-2026-09-08.md`, covering server roles, encoding, global delivery, latency targets, costs, original retention, monitoring and live expansion. Runbook in `docs/media-recovery-runbook.md`.

Validation: `node scripts/cloud-verify.mjs` passed after the final application changes: Site identity, type-check, lint, production build and all 32 test files. Eleven new recovery integration cases also passed individually using SQLite with all actual migrations and mocked provider operations. Two older Academy tests were updated to accept a longer contiguous migration chain while retaining their required Academy/audit migration checks. Existing image-element lint warnings and a large-bundle build warning remain; these were not suppressed.

The local homepage preview returned HTTP 200. No browser interaction/visual QA was requested or performed. A local preview does not establish production database state or real media-provider acceptance.

Remaining dependencies: explicit existing-Site publication/migration authorization; a dedicated TNGO schedule and hosted recovery token; live private recovery acceptance and alert verification; catalogue/source-volume and audience sizing plus a spending ceiling before server trials; independently retained originals for the direct Stream path; protected Academy playback and payment-to-learning acceptance. The implementation is prepared locally, not a claim that launch infrastructure is fully operational.

## Published and activated — 9 September 2026

The later owner instructions authorized publication and then dedicated credential/timer activation. Version 55 is live at https://tngotv.com; the same saved version was redeployed with environment revision 12. Both five-minute recovery/health timers are enabled on the VPS, with successful authenticated empty recovery and healthy heartbeat checks. Earlier statements above describe the pre-release stage. Current evidence and remaining acceptance dependencies are in `docs/release-2026-09-09.md`.
