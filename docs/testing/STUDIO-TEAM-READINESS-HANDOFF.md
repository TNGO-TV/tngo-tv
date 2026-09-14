# Studio team testing readiness handoff — 14 September 2026

**Local candidate passed; full live Studio test is NO-GO until the named hosted gates are recorded.** Three internal clients can begin the bounded entry/denial and owner-facilitated observation script without pre-enrolment. This does not grant them owner or channel permissions or certify unperformed private workflows.

## Source, ownership and commits

Read the five-point task, ownership assignment, current release pointer and integrated FINISH-STUDIOS handoffs. Central was active. Preserved all existing checkouts/history and created isolated `codex/studio-team-readiness` in `/srv/ammosync/workspaces/tngo-studio-team-readiness` from actual integrated v83 `bde42766c2b89f7dfe8d825784d4ae30fe6948c5`. Fresh locked installation completed with `npm run install:ci`; no node_modules copy or lockfile change.

Implementation commit: **`2c564f3`** — scoped client navigation/recovery fixes, actual guard tests, and the reviewed health-script update tool. This document/evidence commit completes the package; obtain its SHA with `git log -1 -- docs/testing/STUDIO-TEAM-READINESS-HANDOFF.md`. Central integrates and releases; no deployment or change to another active checkout occurred.

## Five-point result

1. **Roles/journeys:** [exact permission matrix](STUDIO-TEAM-PERMISSIONS.md) covers overview, homepage, brands/workspaces, appearance, intake/processing/review/player, partners, enquiries, team and excluded provider controls. Real guard tests separate verified owner binding from scoped admin/editor/viewer; unassigned clients, wrong channels, spoofed identity headers, replaced identities and suspended memberships are denied. No pre-enrolment, invitations, course enrolments or broad owner grants were performed.
2. **Defects:** baseline56 targeted tests and10 browser scenarios passed before changes. Four additional browser reproductions exposed initial-session retry absence, silent channel-refresh failure, silently substituted unavailable channel, and overstated administrator team authority. All four are fixed; final14 browser scenarios pass. Existing draft persistence/conflict, artwork review rollback, processing busy/retry, private-player keyboard recovery and upload interruption tests were rerun. The refresh reproduction has a separate `refresh-before/ui.json` because the first combined attempt still displayed the preceding failed page.
3. **Operations/cache:** compared installed and validated health script hashes, prepared tested hash-checked update for Central, and ran only its read-only preflight against the installed file. Actual aggregate hosted health was healthy; timers and both service results were successful. Signed-out private responses were no-store. [Operations/install/cache receipt](STUDIO-TEAM-OPERATIONS.md) identifies the exact installation request and authenticated cache checks still open. No shared Worker/cache/auth policy changed.
4. **Hosted acceptance:** performed only genuine authorized read-only machine-health and signed-out page/API checks. Owner/scoped-member sessions and a nominated private clip were not supplied or used. The owner clarified this is a live internal client test with no pre-enrolment; work continued without provisioning accounts or requesting credentials. The minimum remaining interaction is the existing owner using their own session during the test, actual existing channel members using theirs, and nomination of one rights-cleared clip/destination. If clients have no membership, their expected-denial result is valid but cannot count as private editing acceptance. No owner impersonation or mocked hosted success is claimed.
5. **Finite package:** committed fixes, evidence, exact role matrix, installation instructions, per-area decisions below, and the [plain-language three-person script and bug format](STUDIO-TEAM-TEST-SCRIPT.md). Central retains integration, installation coordination, release and final go/no-go.

## Changes and integration surface

- `app/brand-studio/page.tsx`: Retry Channel Studio after session failure; unavailable requested channel fails explicitly and offers the channel-list link; manual Refresh status shows errors and permits recovery; Team membership is separate from connection administration.
- `scripts/verify-studios-ui.mjs`: four extra browser scenarios, explicit evidence-directory/scenario options; existing default remains compatible.
- `tests/helpers/studios-fixture.mjs`: supports distinct admin/editor/viewer fixture labels.
- `tests/studio-team-roles.integration.test.mjs`: two real-helper/SQL tests with verified-context fixtures.
- `scripts/stage-studio-health-update.mjs`, `tests/studio-health-update.test.mjs`: reviewed dry-run-by-default installer; temporary-file application/refusal tests.

No API request/response contract, migration, schema, account policy, package/lockfile, shared Worker/layout/global navigation, hosting binding or provider setting changed. `/channel-studio` and its `/brand-studio` alias share the changed component. An unavailable explicit channel URL now shows denial instead of silently choosing the first channel; choosing an available channel remains unchanged. Central's installed health copy is still old until Central executes the reviewed apply step.

## Verification and provenance

Final `TMPDIR="$PWD/.sites-runtime/browser-tmp" node scripts/cloud-verify.mjs`: Site identity/type-check/lint/build passed; **435/435 tests**,0failed; lint0errors/68warnings. **14/14 local browser scenarios** passed. An initial shared-/tmp quota interrupted the build/log; the complete rerun on disk-backed temporary storage passed. No unrelated temporary files were removed.

[Validation and source hashes](evidence/studio-team-readiness/validation.json), [browser results](evidence/studio-team-readiness/after/ui.json), [before-fix evidence](evidence/studio-team-readiness/before/ui.json), [isolated refresh reproduction](evidence/studio-team-readiness/refresh-before/ui.json), [actual hosted read-only receipt](evidence/studio-team-readiness/hosted-read-only.json), [installed-script preflight](evidence/studio-team-readiness/health-install-preflight.json).

Browser harness uses actual components/handlers with migrated in-memory SQLite, controlled authentication principals and provider/artwork/recovery substitutes. Role tests load actual AsyncLocalStorage context, request, owner and channel helpers; identity establishment is a fixture, not a Clerk acceptance receipt. No real media encoding or playback is implied. Installer apply tests used temporary files only. Hosted receipts are separately identified and contain aggregate data/headers only.

Reproduce the added browser checks with the available Playwright/Chromium tool installation:

```sh
mkdir -p .sites-runtime/browser-tmp
TNGO_STUDIOS_EVIDENCE_DIR=docs/testing/evidence/studio-team-readiness/after TMPDIR="$PWD/.sites-runtime/browser-tmp" TNGO_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/verify-studios-ui.mjs
node --test tests/studio-team-roles.integration.test.mjs tests/studio-health-update.test.mjs
node scripts/stage-studio-health-update.mjs --check
```

This run used `/tmp/tngo-browser-acceptance/node_modules/playwright/index.mjs`; configure the installed module location for another environment. The repository does not depend on a particular user's laptop.

## Explicit per-area live decision

| Area | Local candidate | Current live test decision / remaining receipt |
| --- | --- | --- |
| Signed-out entry and private denial | Passed | GO for bounded entry/denial checks; hosted307/401/403 and no-store observed |
| Owner overview/Operations navigation | Existing guarded layout retained | Owner-facilitated observation only; actual owner browser walkthrough not performed here |
| Homepage drafts | Save/reload and approval reset pass | NO-GO for declaring hosted draft acceptance; owner real save/reload/conflict required |
| Brands/channel workspace | Scoped guards and switching pass; navigation fixes ready | NO-GO for full member acceptance until candidate release and real assigned/unassigned sessions; creation is owner/Academy access UI |
| Appearance | Readiness and exact-version rollback pass | NO-GO for authentic hosted upload/review until approved material and actual member/owner sessions |
| Intake/upload/resume | Existing interruption/retry/rollback tests pass | NO-GO for hosted acceptance without nominated clip and actual transfer/resume receipt |
| Processing/recovery | Local retry/busy checks and hosted healthy aggregate pass | GO for owner read-only health inspection; Central health-script install receipt remains open; no blanket approval to trigger jobs |
| Curation/private playback | Immutable revision, SQL eligibility and keyboard recovery pass | NO-GO for real clip review/playback/public-catalogue absence claim until actual receipt |
| Partners | Local private draft persistence/recovery passes | Owner-only draft demonstration; hosted save/reload receipt open; activation excluded |
| Enquiries | Local synthetic status/conflict/denial passes | Owner-only read-only demonstration; no live messages or test forwarding |
| Team permission summary | Corrected role labels and actual guards pass | GO after candidate release for inspecting own existing role; no membership changes in client script |
| Import/OAuth, publication, broadcast, provider/billing controls | Preserved | OUT OF SCOPE/NO-GO for this test. OAuth remains a separate explicit gate |

Remaining engineering/operational defect: installed health script lacks stalled-job classification; exact reviewed replacement is prepared. Four new UI defects are fixed locally but not live until Central releases. Remaining acceptance gaps above are not disguised as defects fixed or tests passed. Full-platform reporting/appeals, creator economics and off-host/alert policy inputs remain in the prior finish register, outside this bounded client-readiness change.

## Central action packet

1. Integrate `2c564f3` and this evidence commit; verify against any newer shared source and release through the existing Site workflow when authorized.
2. Review/install the approved health script using STUDIO-TEAM-OPERATIONS.md, then record new installed hash and next service result. No installed file was overwritten by this task.
3. Run the bounded three-person script without pre-enrolment. Use existing authorized sessions; the owner operates owner-only screens. Nominate one private rights-cleared clip at the session. Log inaccessible/unavailable journeys as DENIED AS EXPECTED or NOT RUN.
4. Record actual two-session cache isolation and private media receipts, then make the per-area go/no-go decision. No requirement to expose credentials or share owner sessions.

No outbound task messaging tool was available; this concrete handoff is the coordination package, not a claim that Central has acknowledged installation. No production write, recovery POST, real message, content publication, broadcast, migration restart, import reset, account provisioning, alert activation, archive deletion or redundant backup capture occurred. Existing read-only Drive scopes, Strategy/Grayboe exclusions, private imports, archives and test-only billing remain intact.
