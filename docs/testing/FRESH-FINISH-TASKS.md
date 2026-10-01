# TNGO — ten fresh completion tasks

Current continuation: the Academy recovery implementation is integrated on `codex/tngo-integrated-recovery`, based on Central's v90 release receipt commit `3e3b09c`. Full branch validation passed 71 test files and 12 browser cases. See HANDOFF-INTEGRATED-RECOVERY.md. The dispatch/baseline notes below record the earlier planning checkpoint; they are not the current source state. No standalone patch application is required.

## Dispatch and baseline

Owner explicitly requires FRESH threads. Existing sidebar threads were not resumed or renamed. This session exposes thread listing/reading but no thread creation or message dispatch. Three fresh delegated agents, each with no inherited conversation, received read-only completion audits: `fresh_public_completion`, `fresh_academy_completion`, and `fresh_operations_completion`. They are supporting agents, not new persistent sidebar tasks. The ten implementation tasks below are prepared, not dispatched to sidebar threads.

Repository was clean at `fd01512115aa409beba767cac3480daa5da4a8f3` before this documentation checkpoint. Read-only Site lookup during this task reports active Site `appgprj_6a8c3d1418188191a3467d4d3b44d2b5`, latest version 90, live URL https://tngo.tv. The prior release receipt identifies v90 source `013c1eef27e48c3768c71afb4261955ad1e81419`. Reconcile the exact live deployment again before integration; do not publish this older owner checkout over the newer release.

## Common startup instruction for every fresh task

Continue the existing TNGO application. Read AGENTS.md, the referenced three-owner OWNERSHIP.md, docs/testing/CHECKPOINTS.md, this file and the relevant handoff. Check HEAD and working tree; preserve unrelated changes. Start from the reconciled release baseline in your assigned owner workspace. Do not resume an old conversation. Finish ONE bounded checkpoint, saving commit/source identity, changed files, test commands/results, local versus hosted evidence, open blockers and the next fresh-task prompt. Central integrates shared files, migrations and dependencies and owns publication. Use Node >=22.13, preserve package-lock.json, run npm run install:ci once for a fresh checkout and wait for completion. Code changes require node scripts/cloud-verify.mjs plus relevant acceptance checks.

Keep D1 DB, R2 BUCKET, existing Site identity, private imports, publication review and test-only Stripe. No automatic provider activation, financial launch, content publication or rebranding. Preserve the current mark pending approved logo. Google Drive remains read-only import material; exclude 01. Strategy and both Grayboe demand PDFs specified by AGENTS.md. Never place secrets in prompts, source or evidence.

## The ten tasks

| # | Fresh task title / owner | Work and explicit finish condition |
|---|---|---|
| 1 | TNGO Fresh 01 — Release reconciliation / Central | Reconcile live version, deployed source, three owner branches and pending commits. Assess fd01512 playback fix against current source. Finish with exact candidate SHA, an integration ledger and one agreed route/defect register; no stale-tree deployment. |
| 2 | TNGO Fresh 02 — Public journeys / Public Experience | Use FINISH-PUBLIC-HANDOFF.md and CLOSEOUT.md. Check homepage, Watch discovery/search, Brands, Creators, Shooting Sports, contact and policy destinations on mobile/desktop against the candidate. Fix reproduced owner-scope defects. Finish with route evidence and no unexplained dead ends, broken destinations or misleading empty/error states in the agreed launch scope. |
| 3 | TNGO Fresh 03 — Public playback and accessibility / Public Experience | Follow task 2 in the same owner workspace, not concurrently. Validate real approved public media, native/HLS playback, captions where supplied, seek/mute/fullscreen, keyboard/focus and failure/retry. Finish with named browser/device evidence and explicit unavailable-device gaps; fixture decode alone is not hosted playback acceptance. |
| 4 | TNGO Fresh 04 — Accounts and access / Academy & Accounts | Use FINISH-ACADEMY-HANDOFF.md and CONTRACTS.md. Verify signup/signin/verification/recovery/return-to/signout and access denial with appropriate real test roles. Check policy receipts and cross-account isolation. Finish with an account-role matrix and reproducible evidence; do not infer success from mock auth. |
| 5 | TNGO Fresh 05 — Academy learning / Academy & Accounts | Follow task 4. Integrate the approved playback fix through Central, then validate an approved course from catalogue to entitled lesson playback, refresh and progress. Exercise malformed/denied playback and retry. Document percentage progress versus exact timestamp resume, token expiry and device behavior accurately. Finish with hosted learning evidence and an honest learner contract. |
| 6 | TNGO Fresh 06 — Course commerce / Academy & Accounts | Follow task 5. Exercise test-mode checkout, success/cancel, duplicate/delayed events, entitlement grant and refund/revocation. Verify existing signed-token limitations. Agree accounting event contract with Operations. Finish with test transaction/event evidence and no live charges or unsupported payout promises. |
| 7 | TNGO Fresh 07 — Studios and media lifecycle / Studios & Operations | Use FINISH-STUDIOS-HANDOFF.md and later media workflow handoffs. Validate one owned sample through private upload, archive verification, processing, manual review and controlled attachment; exercise failed/missed callback recovery. Finish with exact asset/job/version identities, no premature publication, and a clear list of direct-upload paths lacking independent originals. |
| 8 | TNGO Fresh 08 — Odoo and operations acceptance / Studios & Operations | Follow task 7. Use v90 Odoo bridge/workflow handoffs. Reconcile installed migration/configuration/mappings and validate explicitly eligible enquiry/catalogue flows, consent routing, idempotency, retries and failures. Confirm operational recovery/alert evidence, assigning unresolved restore work to Central's release gate. Finish with scrubbed delivery receipts or exact blockers; deployed integration code is not proof of delivery. |
| 9 | TNGO Fresh 09 — Video backend decision / Operations research, user decision | Independently inventory asset minutes/bytes, retained originals, usage/concurrency, regions, invoices and VOD/live needs. Compare existing Stream/R2, Mux and Bitmovin using current official documentation and workload-based costs. Define encoding quality/ladder requirements, startup/rebuffering and live glass-to-glass latency targets, regional tests, retention/restore and exit portability. Finish with a scored decision and a small reversible pilot specification. No migration or purchase by default; no dependency on this decision for shipping already working video. |
| 10 | TNGO Fresh 10 — Integrated release and acceptance / Central | After applicable tasks 1–8: integrate owner commits, run cloud-verify on exact candidate, close launch-critical defects, confirm backup/restore/alerts and required hosted tests, then publish only under applicable authorization through existing Site workflow. Verify deployment SHA/version and smoke actual journeys. Finish with tester pack, support/rollback ownership and a go/no-go record. Web/PWA, native stores, TV, live broadcasting and paid launch each need explicit scope/status. |

## Scheduling

Task 1 establishes a safe common baseline. Public tasks 2→3, Academy tasks 4→5→6 and Operations tasks 7→8 can then proceed in parallel across their separate assigned workspaces. Each arrow is a NEW task after the prior checkpoint; never put concurrent writers in one owner checkout. Task 9 is independent research and may run alongside completion. Task 10 is the integration/release gate, not a promise to deploy with unresolved blockers.

Public workspace: `/srv/ammosync/workspaces/tngo-public-experience`. Academy workspace: `/srv/ammosync/workspaces/tngo-tv-current`. Operations workspace: `/srv/ammosync/workspaces/tngo-studios-operations`. Central must reconcile its current integration checkout rather than assume an old task ID is still authoritative.

## Returned fresh-agent findings

All three delegated read-only audits completed. No implementation or hosted acceptance was performed by those agents.

- Public: newer source already contains earlier recovery/navigation and age-gate improvements. Read `013c1eef:docs/testing/HANDOFF-PUBLIC-RESTART-20260921.md` and `HANDOFF-CP-DIRECT-URLS-20260924.md` before reopening historical defects. Add `/advertise`, `/install` and pre-entry legal readability to task 2. Investigate enquiry availability recovery, malformed catalogue/playback responses and stale requests before calling them defects. Caption metadata for the official library remains a shared contract. Task 3 includes responsive/keyboard/focus acceptance; physical-device gaps must remain visible.
- Academy: fd01512 addresses the silent playback-preparation hang still present in inspected v90 source. Historical evidence is 12 intercepted browser cases and the complete 59-file verifier, not hosted HLS acceptance. Use two distinct test accounts to prove persisted learning and cross-account denial. Historical payment tests use synthetic provider transport; actual Stripe-test lifecycle remains separate. Existing tokens can survive revocation for up to two hours; percentage completion is not exact timestamp resume. TV owner-only approval and creator accounting are separate scope decisions.
- Operations: verify migration 0036, independent catalogue/CRM configuration, mapping freshness and consent-gated delivery before claiming Odoo operational. Test ambiguous acknowledgement/retry without duplicate leads. A direct Stream upload does not establish independent R2 master retention. Current timers, delivered alerts and isolated restore evidence are still needed; historical receipts are not current uptime evidence. General appeals, creator ledger/payout and live distribution are implementation/contract gaps, not issues that more fixture tests can close.
- Backend: collect actual workload, invoices and master coverage first. Measure upload-to-ready, playback startup/rebuffering and live glass-to-glass latency separately. The queue records US→Europe→Asia rollout; include South African audiences if required by the owner. No regional benchmark or alternative-provider implementation was established by these audits.

Documentation-only checkpoint: no code changes, test rerun, deployment, provider activation or external messages. Fresh sidebar thread creation remains unavailable in this session. Next action is to create the fresh task 1 coordinator and owner tasks from these briefs using a client/session that exposes task creation; do not represent this document as proof of dispatch.

## Product and technical links discussed

- TNGO: https://tngo.tv
- Monterosa: https://monterosa.co/
- LiveLike: https://www.livelike.com/
- Pulselive Experience Platform: https://www.pulselive.com/our-technology/experience-platform
- Bitmovin industries: https://bitmovin.com/industries/
- Mux: https://www.mux.com/
- Odoo: https://www.odoo.com/
- Mux Video documentation: https://www.mux.com/docs/guides/video
- Mux Data documentation: https://www.mux.com/docs/guides/data
- Mux pricing: https://www.mux.com/pricing
- Cloudflare Stream: https://developers.cloudflare.com/stream/
- Cloudflare R2: https://developers.cloudflare.com/r2/

The six vendor references serve different roles; this list does not imply purchasing or integrating all six. Current source uses Stream/R2 and contains Odoo integration. Mux/Bitmovin selection needs the task 9 evidence. Engagement features inspired by Monterosa/LiveLike/Pulselive are a separate product roadmap, not automatic release blockers.
