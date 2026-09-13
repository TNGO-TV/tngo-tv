# TNGO testing readiness plan — 14 September 2026

Prepared 13 September 2026. Timezone: Africa/Johannesburg (SAST).

## Objective and deadline

Make the existing TNGO application ready for controlled user acceptance testing on 14 September. Cover every existing page/API and the complete visitor, learner, instructor, brand and owner journeys. Fix release-blocking gaps and retain evidence that distinguishes local simulation, real provider acceptance, and actual user acceptance.

The owner confirmed both internal and external invited testers and requires readiness tomorrow. The exact start time was not specified; use 08:00 SAST on 14 September as the planning deadline, not a confirmed appointment. Both groups are mandatory scope. Use existing production identity with Google limited to its approved test users, Stripe test mode, and isolated test data. External email/password signup, verification and login must work; if Google is offered to these testers, their eligibility and the real consent journey must also pass. Internal ticket-based sessions are not sufficient evidence for external readiness. This is a testing release, not authorization for real charges, creator payouts, public Google consent, a new infrastructure provider, or publication of fixture courses.

User approved publication of version 74; that release is live. Future changes follow the existing supported Sites workflow and applicable publication approval. Existing TNGO Site identity, D1 DB, R2 BUCKET, editorial approval and private-import boundaries remain intact.

## Verified baseline and corrections to older records

- Live version 74 contains Academy paywalls and owner on/off controls; source implementation checkpoint 72f34dd, release record checkpoint 70227e5.
- Latest implementation passed identity, typecheck, lint, production build and 43 test files, plus isolated desktop/mobile paywall controls.
- Repository inventory: 42 page routes and 112 API routes, excluding layouts/components and metadata routes. These counts are scope inventory, not test coverage.
- XML sitemap is missing; robots currently allows crawling broadly. Complete both the information architecture map and search-engine sitemap.
- Updated production-connection documentation records complete Clerk DNS/SSL/mail/Google setup, matching hosted live keys, explicit owner binding and a real owner session check. Google remains limited to approved test users. Older “setup pending” records are superseded; verify current behavior, do not recreate the instance or repeat DNS changes.
- Updated recovery documentation records dedicated TNGO scheduling as active. Verify current heartbeat and alert/recovery behavior rather than assuming it has not been deployed.
- Real public channel playback has prior evidence. Academy payment-to-video acceptance remains separate from isolated payment/SQL tests and from public film playback.
- Last Academy catalogue check returned no published courses. Use clearly labelled fixtures only in an isolated testing environment. A real hosted published Academy journey requires owner-approved real content; do not silently publish a test class on the public site.

## Work packages and completion criteria

| ID / priority | Work | Deliverable and acceptance |
| --- | --- | --- |
| W1 / P0 | Reconcile current source, live release, hosting settings and evidence; inventory every page/API, role, dependency and side effect. | Route/workflow matrix covering all 42 pages and 112 APIs. Each entry marked verified, needs test, defective, or intentionally unavailable. Old handoff status replaced by current evidence with timestamp. |
| W2 / P0 | Confirm a usable testing environment, accounts, data and provider access. Reuse existing isolated setup. Define owner, instructor, brand editor, brand viewer, purchaser, non-purchaser and anonymous scenarios. | Test accounts and data are scoped and labelled; no production grants or content overwritten. Real provider callbacks reach the correct environment. Credentials stay in approved secret stores. If this cannot be established, hosted provider acceptance is explicitly blocked rather than replaced with mocked evidence. |
| W3 / P0 | Audit and complete public navigation, redirects, query/deep links, search/filter behavior and empty/error states. Cover Home, Watch, TV, Brands/manufacturers, Shooting Sports, Creators, Academy, account entry and activation. | Human-readable sitemap plus generated sitemap.xml using the canonical domain and only eligible public routes/approved dynamic records. Private Studio, learner, checkout, account and preview URLs excluded. Robots references sitemap; private access remains server enforced. Crawl tests detect broken internal links, missing destinations and incorrect indexing. |
| W4 / P0 | Verify account journeys and role isolation with the current provider setup. | Sign up, email verification, password sign-in, password recovery, approved Google sign-in, sign-out, session expiry, return-to links and account access pass. Owner/instructor/brand scope and cross-account denial pass, including guessed IDs and revoked grants. Device/TV approval, expiry and denial tested. Actual inbox/Google behavior distinguished from test-ticket sessions. |
| W5 / P0 | Complete the Academy business flow and fix defects. | Create/edit class → price → modules/lessons/resources → private cover/trailer/video upload → processing → moderation → owner review → approved release → discovery → enrollment/checkout → webhook → library → protected video/article → progress/resume/completion. Test paywall off/on, free-to-paid upgrade, valid purchaser retention, cancellation, delayed/duplicate/invalid payment events, refund and dispute. Unauthorized users cannot read lesson bodies or obtain media tokens. No phantom success or lost progress. |
| W6 / P0 | Complete owner and content operations across all Studios. | Homepage draft/preview/publish; channel artwork/media and rights; brand invitations/roles/enquiries; partner drafts/approval/placement; Academy controls; access revocation; upload/recovery controls. For each: permission, validation, save, reload, conflict, failure/retry and audit. Draft/private records never appear through public endpoints. Test writes use isolated data. No unsolicited external messages or syndication. |
| W7 / P0 | Verify existing infrastructure and operational recovery. | Redacted inventory of Site/domain/TLS, bindings, database migration state, object storage, Stream, callbacks, identity and recovery services. Private test upload and playback, interrupted transfer/resume, duplicate/late callbacks, processing failure, lease/retry and heartbeat behavior verified. Database backup/restore rehearsed in isolation; representative object presence/checksum/retention evidence collected. Runbook identifies operator, recovery action and rollback/forward-fix procedure. |
| W8 / P0 | Security, usability and release regression. | Negative authorization tests, CSRF/same-origin controls, input handling, private caching, token exposure and payment amount authority checked. Desktop/mobile layouts, keyboard/focus, 200% text, form errors and loading/unavailable states checked. Existing verifier passes with no new unexplained warnings; all P0/P1 issues fixed and retested for in-scope journeys. |
| W9 / P1 | Provider operations and realistic performance baseline. | Measure page load, API latency/error rates, video startup, seek/rebuffer and upload processing on South African and at least one international connection when available. Bounded concurrency tests run in isolation; do not stress the live site. Record actual samples, conditions and limits. Verify the recovery alert reaches the designated operator in a controlled rehearsal. Missing regional/device observations stay unverified. |
| W10 / P0 | Freeze, release and tester handoff. | Exact validated source/version recorded; migration and rollback review complete; supported Sites publication succeeds when approved; post-deploy read-only smoke passes. Tester pack, accounts/access instructions, expected outcomes, issue register and known limitations delivered. Final go/no-go entry records what testers may actually test. |

## Execution order and time boxes

These are planning estimates, not a guarantee that provider-dependent work will finish in one day. Surface a blocker immediately; do not consume the final regression window trying to conceal it.

1. First 60–90 minutes: W1/W2 baseline, route inventory, tester-environment readiness and dependency checks. Start provider/access blockers immediately. Publish the initial P0/P1 issue list.
2. Main implementation window: W3–W7, prioritizing identity → private media → class approval → payment → access/progress. Work on independent sitemap/navigation and Studio defects while provider questions are being resolved. Expected effort is several hours and depends on findings.
3. Before the final two-hour window: W8/W9 regression and recovery evidence. Stop optional feature additions. Only fixes needed for testing readiness proceed.
4. T−2 hours before testing (06:00 SAST for the assumed 08:00 start): feature freeze. Run the full verifier and repeat affected end-to-end tests against the frozen candidate. Record unresolved items and affected tester journeys.
5. T−1 hour (07:00 SAST for the assumed 08:00 start): go/no-go review, approved release, deployed smoke, tester account checks and handoff.
6. Testing start: testers execute the scripted journeys and exploratory checks. Capture defects with reproduction steps, role, browser/device, time, expected/actual result and evidence.
7. During testing: triage access/data/payment failures first. Use scoped fixes and the same validation/release workflow; avoid unreviewed concurrent edits to the test baseline.

If the actual start time leaves less time than these windows, reduce the advertised testing scope explicitly. Do not call every workflow ready merely to meet the calendar.

## Testing scenarios by role

| Role | Required journeys |
| --- | --- |
| Anonymous visitor | Age gate, navigation/discovery, public film playback, approved trailers, search/filter, locked class, sign-in entry; denial on private URLs. |
| Learner without purchase | Signup/login, join free class, paid checkout, cancellation/pending/error, paywall changes, denied private media, library and account. |
| Paid learner | Verified test payment, lesson video/article access, seeking, progress reload/completion, duplicate checkout prevention, refund/dispute revocation and repurchase. |
| Instructor | Scoped class creation/editing, price/resources/curriculum, private media transfer, processing/review status, submission and requested changes; no owner-only publication or paywall changes. |
| Brand editor/viewer | Correct workspace, invitations, scoped media/artwork, drafts and enquiries; viewer writes and cross-brand access denied. |
| Owner/operator | Content moderation and release, Homepage Studio, Brands, Academy controls, partners, access management, media recovery and audit inspection. |

At minimum check current desktop Chrome/Edge and mobile Safari/Chrome through available browsers; distinguish emulation from physical-device testing. Include tablet/TV/browser activation where available and record any device not observed.

## Defects and evidence

- P0: account takeover, private media/content disclosure, wrong-account grants, unintended real charge, destructive data loss, or site-wide outage. Stop affected testing and release.
- P1: an in-scope primary journey cannot complete, saves incorrectly, cannot recover, or loses legitimate access/progress. Fix before that journey enters testing.
- P2: non-blocking usability/layout issue with a documented workaround. Track for the next pass.
- Every defect needs an owner, affected route/role, reproduction, expected/actual result, evidence, fix revision and retest result.
- Record evidence type explicitly: static inspection, isolated integration, simulated browser, real provider, or human UAT. Do not collapse these into one “passed” field.
- Keep secrets, tokens and unnecessary personal information out of the tester pack and logs.

## Full completion backlog beyond the first testing release

These remain in scope for platform completion. They are not prerequisites to invite testers into already verified functionality, and they must not be represented as live capabilities until completed.

| Item | Completion dependency and test |
| --- | --- |
| Automated content classification | Approved provider/data-handling policy and access. Connect private-media job/result/retry adapter, version-bound findings, owner decisions and failure handling. Until then, explicitly test the existing manual review workflow; no automated safety claim. |
| Reporting and appeals | Define submitter, reviewer, status and resolution workflow; implement durable scoped records, moderation actions and audit; test abuse and permissions. |
| Creator fees, revenue share and payouts | Approved commercial terms and provider setup. Build ledger/reconciliation/onboarding as required, test using provider test mode, then obtain separate real-payment launch authorization. |
| Public Google OAuth expansion | Owner manages approved tester eligibility for tomorrow. Public consent changes require their applicable provider configuration and approval; do not open it as a shortcut. |
| Wider performance and resilience | Representative SA/international devices and networks, agreed concurrent audience, provider limits/cost cap, sustained tests and restore/incident drills. A small smoke test cannot certify scale. |
| Universal independent media retention | Confirm masters/exportability/checksums and retention per ingestion path; rehearse restoration for each supported path before claiming full recoverability. |
| Live broadcast/syndication activation | Verify existing workflow/state/denial behavior in isolation first. Real ingest, standby/recovery and each destination require credentials, authentic material and applicable broadcast/publication authorization. |
| 4K or alternate encoding infrastructure | Optional expansion requiring an agreed trial, workload and spend limit; preserve the existing HD platform for tomorrow. |
| Account reset/cutover | Only if still required after current-state reconciliation; explicit scoped inventory and authorization. Never reset real accounts merely to prepare testers. |

## Dependencies needed from the owner/testing lead

- Exact testing start time on 14 September (SAST), if different from the assumed 08:00 readiness target, and a named person to receive issues. Both internal and external invited testers are already confirmed; do not ask the audience question again.
- Tester identities/eligibility, especially for Google’s restricted test-user configuration; credentials must not be shared in chat.
- Access to approved sample material for a real hosted Academy acceptance journey, or agreement that those checks use isolated fixtures and remain explicitly unverified on the public site.
- Applicable publication approval for the final test candidate; existing approved operations/setup are reused without asking again.
- Provider/commercial decisions only where a missing integration actually needs them. These must not block independent application fixes.

## Go/no-go checklist

Internal and external account entry are mandatory; do not narrow this to internal-only testing without the owner changing the requirement. Proceed with a named testing scope only when: the exact build is deployed/identified; required accounts can enter; primary allowed journeys complete; forbidden journeys are denied; test-only payment mode is confirmed; content stays private until approved; no open P0/P1 issue affects the named scope; recovery owner/runbook exist; and testers have clear scripts and a defect-report path.

A blocked integration is labelled unavailable and excluded explicitly from the named scope, never silently counted as completed. Keep the issue open with the evidence and dependency needed to finish it.

## Deliverables

1. Route and role coverage matrix with all pages/APIs.
2. Human-readable site map and generated XML sitemap/robots checks.
3. Fixed application source and reviewed migrations.
4. Per-workflow automated/browser/provider evidence.
5. Redacted infrastructure inventory and tested recovery/restore notes.
6. Severity-ranked issue register and unresolved dependency list.
7. Frozen release record and go/no-go decision.
8. Tester guide with role-based scripts, access instructions and reporting template.
