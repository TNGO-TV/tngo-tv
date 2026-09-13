# CP0 handoff — planning complete

## User direction

Complete TNGO workflows, sitemap and infrastructure for internal AND external invited testing on 14 September 2026. Exact time is unspecified; 08:00 SAST is a planning assumption only. User now requires separate tasks at checkpoints, with a saved handoff each time. Execute one checkpoint per task.

## Baseline

- Repository: `/srv/ammosync/workspaces/tngo-tv-current`. Read root `AGENTS.md`.
- Live Site: `appgprj_6a8c3d1418188191a3467d4d3b44d2b5`, https://tngotv.com.
- Version 74 is published successfully, with Academy paywalls and owner on/off controls. Source checkpoint `72f34dd`; release record checkpoint `70227e5`.
- Latest plan checkpoint before this handoff: `9ea5755`. No application changes in CP0.
- Latest application verification: 43 test files, typecheck, lint and build passed. Paywall browser checks used isolated API fixtures.
- Production identity setup and owner session acceptance were completed according to updated `docs/clerk-production-connection.md`; older readiness notes claiming DNS/owner setup is pending are stale. Google remains test-user-only.
- Dedicated TNGO media recovery scheduling has been activated according to updated `docs/media-recovery-runbook.md`; verify current health rather than rebuilding it.
- Last public Academy catalogue was empty. Do not fabricate/publish classes for provider tests. Use isolated fixtures with truthful evidence or approved real content.

## Saved plan

- `docs/testing/TNGO-TEST-READINESS-PLAN-20260914.md`: work packages, gates, deadlines and outstanding platform integrations.
- `docs/testing/route-coverage-20260913.csv`: 42 page routes and 112 API routes. Inventory only; test coverage must be reconciled.
- `docs/testing/CHECKPOINTS.md`: task boundaries and handoff protocol.

No test users, runtime settings, providers, public content or infrastructure were changed by planning. No new publication was performed for CP0.

## Next task: CP1 — Accounts and testing environment

Reconcile current production identity and the reusable isolated acceptance setup. Verify internal AND external account paths, role boundaries, session/sign-out/return-to behavior and tester eligibility. Follow the Clerk skills for actual Clerk work. Reuse existing completed setup and authorization; do not repeat DNS/instance creation or owner designation.

Check real email/password signup/verification/login/recovery and Google behavior where accessible, distinguishing actual provider sessions from mocked/short-lived-ticket acceptance. Preserve Google's restricted test-user audience. Establish account/data scope for later Academy and Studio checks without changing production grants or publishing fixture content.

Implement/fix defects found within CP1. Record actual missing provider access, tester eligibility, approved content or other dependencies early; keep secrets out of task text and evidence. Do not re-ask whether testing is internal or external; both are confirmed. Do not re-ask permission for already-authorized completed identity setup.

Finish with focused evidence, required verification for any code changes, an updated coverage/issue record and `docs/testing/HANDOFF-CP1.md`. Then end the task and hand off CP2. Do not proceed through all remaining checkpoints in this task.

## Fresh-task prompt

Continue TNGO CP1 from docs/testing/HANDOFF-CP0.md in /srv/ammosync/workspaces/tngo-tv-current. Read AGENTS.md and docs/testing/CHECKPOINTS.md. Complete only CP1: accounts and testing environment for internal and external invited testing tomorrow. Fix issues, verify the results, save HANDOFF-CP1.md, and stop for the next task. Preserve existing Site/D1/R2, publication approvals and Stripe test mode.
