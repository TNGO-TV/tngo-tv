# Studios finishing handoff — 14 September 2026

Executed the five-point STUDIOS.md assignment on `codex/tngo-studios-operations`. This is a local engineering and decision package for Central, not full-platform or hosted acceptance. No further synthetic Drive checkpoints were created.

## Source and commits

Clean Studios SO20 `538a030` was fast-forwarded to integrated v81 source `49b84525c00ff458186bf6206ef0a19895511541`, preserving history. The existing Site was checked read-only: `appgprj_6a8c3d1418188191a3467d4d3b44d2b5`, active, hosted version81. Central's fresh verified backup receipt remains the recovery baseline.

- `fac48ba` — daily Studio recovery fixes, malformed workspace input handling, actual UI harness and media transaction acceptance.
- `82c67fb` — stalled-job health correction, offline operational configuration and recovery runbook.
- This handoff/evidence commit — named-function boundaries, full route register, acceptance checklist, product decisions and hashed validation receipt. Its SHA is available from `git log -1 -- docs/testing/FINISH-STUDIOS-HANDOFF.md`.

Central can integrate these commits in order on v81 or a newer compatible baseline, then run the combined verifier. No deployment was performed. The installed recovery scripts are separate from this checkout and have not been updated.

## Five-point disposition

| Assignment point | Delivered | Still open, explicitly |
| --- | --- | --- |
| 1. Baseline and ownership | Integrated v81 adopted; all22 mixed routes mapped to named functions; all78 inherited rows retained with updated evidence | Central acknowledgment of shared helper/accounting/reporting interface requests; no conflicting implementation started |
| 2. Daily Studio operation | Homepage approvals reset on saved reload; enquiries retry/conflict recovery; partner committed version survives failed refresh; approved-only artwork readiness and refresh; workspace non-object JSON400. Actual browser and SQLite persistence checks | Hosted owner/member/wrong-channel sessions; authentic artwork upload; Academy-owned workspace/access form acceptance. Not every daily workflow permutation has been browser-accepted |
| 3. Media beyond Drive | Actual editorial UI save/reload and immutable version/audit rollback checks; private playback joins/rights/channel denial and redacted provider failure; player recovery/focus; processing retry/busy UI; existing multipart/direct-upload/recovery tests rerun | Small real private upload/interrupt/resume/encode/review/playback receipt; Central's real OAuth session/denial/replay gates |
| 4. Operational/product engineering | Manual review contracts exercised without release; accounting/refund/broadcast inventory reconciled; stalled monitoring defect fixed; concrete config/runbook and eight missing operator inputs recorded | General reporting/appeals and creator ledger/payout products remain unimplemented pending the specific governing contracts; provider classifier/live distribution/off-host/alerts still require decisions and acceptance |
| 5. Finite finish package | Full verifier429/429,10 browser scenarios, source hashes, route matrices, exact checklist and this handoff | Central integration/release and explicit invited-testing scope/go decision |

## Changed files and contracts

Application: `app/api/studio/channel-workspaces/route.ts`, `app/brand-studio/channel-appearance.tsx`, `app/studio/homepage/page.tsx`, `app/studio/enquiries/page.tsx`, `app/studio/partners/page.tsx`.

Tests/tooling: `tests/studios-finishing.integration.test.mjs`, `tests/helpers/studios-fixture.mjs`, `tests/fixtures/studios/entry.tsx`, `scripts/verify-studios-ui.mjs`; `scripts/media-recovery-health.mjs` and its existing test; `scripts/check-studios-operations.mjs`, `ops/studios-operations.json`.

**No migration, shared schema, worker, package/lockfile, hosting binding, global layout/style/navigation or authentication policy change.** Homepage and public enquiry document contracts are unchanged. The workspace endpoint now returns the existing400 error envelope for null/array/scalar JSON instead of throwing; valid201 response is unchanged. Health CLI exit2 now includes stalled>0; cadence and the server's stalled threshold are unchanged. All private/publication and test-only Stripe boundaries remain.

## Evidence and reproduction

`evidence/finish-studios/validation.json` records source hashes, v81 identity, Node22.22.1/Linux,429 passed tests, zero failures, successful type-check/build, and lint0errors/68warnings. `ui.json` records all10 passing browser scenarios; `timers.json` records read-only timer status; `operations-readiness.json` lists eight missing inputs.

Run from this repository:

```sh
node scripts/cloud-verify.mjs
node --test tests/studios-finishing.integration.test.mjs
mkdir -p .sites-runtime/browser-tmp
TMPDIR="$PWD/.sites-runtime/browser-tmp" TNGO_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/verify-studios-ui.mjs
node scripts/check-studios-operations.mjs
```

Browser prerequisites: Playwright with installed Chromium; this run used the existing TNGO tool installation at `/tmp/tngo-browser-acceptance/node_modules/playwright/index.mjs`. Set the module path for another environment, or omit it when Playwright resolves normally. The application lockfile is unchanged. Disk TMPDIR avoids the observed shared-memory Chromium failure. The offline operations check deliberately exits2 until eight required inputs are supplied; it is not a live health request or an installer.

The browser harness mounts **actual client components** with local navigation substitutes and a temporary HTTP server. Homepage, enquiries, partners, editorial review, channel/session projections and private-playback rejection execute actual handler source over freshly migrated in-memory SQLite. Authentication principals are controlled fixtures; artwork and processing browser transports are substituted. External delivery is blocked. Private-player failure is verified, not real HLS playback. Separate transaction cases exercise actual artwork PATCH and playback SQL with signer substitutes. The fixture does not certify Clerk, production D1 transactions, real R2 transfer or Stream encoding.

Existing full-suite coverage includes actual multipart acknowledgement/retry/cancel/lease/rollback, direct-upload interruption/resume and lost acknowledgement, media recovery/provider identity checks, homepage/partner/enquiry transaction guards, and broadcast lifecycle tests. SO2–SO20 evidence is reused; the completed production Drive import was not restarted. No source exclusions or read-only scopes changed.

## Review package and minimum owner interaction

- [Function ownership —22 routes](FINISH-STUDIOS-BOUNDARIES.csv)
- [Full Studios route register —78 rows](FINISH-STUDIOS-ROUTES.csv)
- [Product gaps and precise Central interface requests](FINISH-STUDIOS-DECISIONS.md)
- [Recovery/monitoring runbook](FINISH-STUDIOS-OPERATIONS.md)
- [Operator UI and hosted-media checklist](FINISH-STUDIOS-ACCEPTANCE.md)

**Invited-testing blockers:** Central completes hosted owner OAuth/session receipts and scoped-role acceptance; owner nominates one real rights-cleared small private clip and performs upload/resume, manual review and private playback; testing lead names support/report recipient and confirms scope; operations owner accepts escalation/recovery responsibility. A fixture or completed-import screenshot does not satisfy these gates.

**Remaining full-platform engineering:** user reporting/review actions/appeals, approved classifier integration if required, creator event ledger/share/refund adjustments/payout onboarding/reconciliation, authorized live destination acceptance, and off-host backup plus alert delivery. The decision register specifies the missing behavior and responsible owner for each. These are not hidden under a generic deferred status or claimed as implemented.

The eight operational inputs are off-host destination, key custodian, retention, RPO, RTO, restore executor, alert destination and alert operator. The current backup/exporter state was reused without another capture. No live provider activation, enquiry/alert messages, payout, broadcast, publication, import restart, object deletion or infrastructure changes occurred. Central owns release and final gates. No outbound task messaging tool was available; this package has not been represented as acknowledged by Central.
