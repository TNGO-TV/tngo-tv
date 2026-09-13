# CP6 — frozen candidate and go/no-go

13 September 2026. **NO-GO for the requested internal and external invited UAT.** Mandatory normal account entry, role acceptance and primary hosted journeys remain unverified. No scope reductions or risk acceptances have been supplied. Independent local engineering checks can continue; this is not permission to invite testers into unverified workflows.

## Frozen candidate and regression

Candidate: `6d4a4fea1369699a29f4da7b480416e2e0575ab7`; exact tree and identity/lockfile hashes are in [CP6 evidence](evidence/CP6-readiness.json). CP6 adds documentation/evidence only. The checkpoint commit preserves this application candidate unchanged. Re-freeze and revalidate if application source, dependencies or migrations change.

Reused [CP5 validation](evidence/CP5-validation.json): identity, typecheck, lint, build and all **46 test files passed**, 68 existing lint warnings and zero errors. Git comparison with CP5's starting baseline confirms only CP5 documentation and the isolated restore script changed. The script's successful rehearsal is separately recorded in CP5. Per CHECKPOINTS.md rule 4, no unchanged full suite was rerun for this documentation checkpoint. These are local/simulated results, not provider or human acceptance.

Fresh Sites reads confirm the original active public Site, latest version **74**, and active tngotv.com TLS. The historical tngo.tv domain is pending and unchanged. CP6 HTTP observations are preserved separately from earlier passing crawls, including failed attempts and user-agent differences. Nine browser-like-user-agent checks matched version 74: three public pages and robots returned 200, sitemap remained 404, and four private APIs returned 401 with private/no-store caching. Default Python-user-agent requests first returned 403; both observations are retained without guessing the cause. Homepage GET took 4.217 seconds, which does not close CP5-04. No signed-in browser or post-deployment smoke is claimed.

## Consolidated gate register

All entries remain open. Proposed exclusions below are **not owner-accepted limitations**. Detailed reproduction and acceptance scripts remain in their originating CP documents.

| Gate | Readiness impact / closure evidence | Responsible role (person not confirmed) |
| --- | --- | --- |
| CP1-01 | P1 mandatory: owner and external learner normal signup, real inbox verification, login, return-to, sign-out and denied private access after sign-out | Testing lead and account holders |
| CP1-02 | P1 mandatory: reachable recovery, actual reset mail, new-password login and observed session behavior; absent initial reset control is not a confirmed defect | Account holder/testing lead |
| CP1-03 | P1 if Google offered: approved tester consent and callback; otherwise explicitly agree an email/password-only scope | Owner and eligible Google tester |
| CP1-04 | P1 mandatory role UAT: named roster, approved scoped grants/invitations, hosted allowed/denied/revoked access | Owner/testing lead |
| CP2 release | Sitemap/robots, noindex, eligible links and typography fixes need authorized deployment and actual-release verification | Release operator |
| CP3-01 | P1 Academy: approved authentic course material, private transfer, processing, review, changes and explicitly authorized release | Owner/instructor/testing lead |
| CP3-02 | P1 commerce: real Stripe test-only success/cancel/pending/failure/retry, webhook, exact amount, refund/dispute and repurchase | Owner/provider operator/test learner |
| CP3-03 | P1 learning: real protected desktop/mobile video, seek/retry, reload/completion and cross-account/revoked denial; existing tokens may last two hours | Testing lead/learners |
| CP3-04 | Decision: percentage persists; exact cross-session video timecode does not. Accept explicitly or implement and test before advertising it | Owner |
| CP3-05 | P1 release: deployed editorial audit/error handling and progress-conflict verification | Release operator/testing lead |
| CP4-01 | P1 Studio: hosted invitations/revocation, homepage, artwork/rights, instructor, partners, enquiries; save/reload/conflict/retry and permissions | Owner/brand editor/viewer/instructor |
| CP4-02 | P1 if viewer TV activation offered: approval currently owner-only; agree owner-operated scope or implement learner activation, then real device tests | Owner/device tester |
| CP4-03 | P1 if broadcast offered: authentic material, authorized destinations/credentials, ingest/delivery/stop/recovery. Proposed unavailable until accepted | Owner/broadcast operator |
| CP4-04 | P1 release: deployed enquiry failure/retry and Studio permission acceptance | Release operator/testing lead |
| CP5-01 | Operational gate: complete live migration/backup inventory, retention/access, actual backup restored in isolation, named custodian and approved RPO/RTO | Owner/recovery operator |
| CP5-02 | Storage gate: fresh object/full-checksum/retention evidence and real private transfer/resume/processing/recovery/playback | Storage/provider operator |
| CP5-03 | Operational gate: external destination and named recipient, controlled alert receipt and host-loss rehearsal; delivery currently unconfigured | Owner/recovery operator |
| CP5-04 | Performance gate: investigate slow initial requests; SA/international browser/video/upload observations and agreed isolated concurrency | Testing lead/performance operator |
| CP6-01 | Release approval: exact candidate above has no recorded publication approval; version 74 approval does not cover it | Owner |
| CP6-03 | Coverage gate: route register contains 42 pages, 112 APIs and two metadata routes; 73 rows still say Needs coverage reconciliation. Map each to actual evidence or explicit blocked scope before claiming complete route acceptance | Engineering/testing lead |
| CP6-02 | Coordination: confirm testing start time, named issue recipient and roster; 14 September 08:00 SAST remains an assumption | Testing lead |

No new confirmed P0 defect was established. This does not certify absence of P0 defects. Known P1 fixes remain **locally fixed, release pending**: CP3-F01 editorial audit workspace selection and CP3-F02 controlled async error handling (`80e3f2c`); CP4-F01 atomic enquiry/audit save (`c204f14`). Existing integration regressions passed in CP5. Their live closure depends on CP3-05/CP4-04. Acceptance gaps are not relabelled as confirmed software defects or closed by the suite.

## Release review and hold

The reviewable source contains CP2 sitemap/navigation/typography corrections, CP3 editorial/error fixes and CP4 enquiry atomicity. Checkpoint history preserves all changes. No CP2–CP6 SQL migration change is proposed; complete live migration state remains uncertified, so do not infer that production has every required column. Local default preview state was previously stale; use isolated migrated fixtures for development.

Release is held pending CP6-01 and the relevant acceptance decisions. The applicable user instruction in HANDOFF-CP5 says: “do not infer approval from version 74 or this handoff.” No source push, saved Site version, deployment, DB migration, provider mutation or content release occurred. Publication alone would not close the other gates.

After applicable approval, use the existing Sites hosting workflow with the exact reviewed source: configure local execution profile if needed, reuse/build validated output as appropriate, commit/push exact source, package, save and deploy to the existing public Site without changing audience/DB/BUCKET. Record full deployed revision/version and successful deployment status. Check public navigation, sitemap/robots/noindex and private API denials; execute approved signed-in editorial/enquiry regressions and account/provider scripts. Do not use synthetic production content or destructive fault injection to demonstrate rollback.

Rollback preparation must identify the currently deployed version and source compatibility before release. A source rollback does not restore D1, R2 or provider state. Use CP5's recovery procedure and an authorized isolated actual-backup rehearsal; never blindly replay migrations or claim the synthetic restore proves production recovery.

## Handoff decision

Tester scripts are prepared in [CP6 tester pack](CP6-TESTER-PACK.md), **held for readiness sign-off**. No invitations/messages were sent. Internal and external groups remain mandatory. The next bounded task should close account/coordination acceptance first; carry remaining gates forward and return to release sign-off only with concrete evidence and applicable approval. No overall testing date commitment is made by this checkpoint.
