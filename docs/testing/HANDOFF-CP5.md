# CP5 handoff — isolated restore passed; operational gates remain

## Completed

- Began at clean `c204f1450079b66cf7e389ae82689077cca71fe9`. Read-only Sites checks confirm existing active Site/version 74 and active tngotv.com TLS. Historical tngo.tv domain remains pending; unchanged.
- Confirmed both dedicated recovery timers active and latest services successful. Recent journal shows healthy/recent heartbeat and empty passes. No credential access, service changes or extra recovery invocation.
- Reconciled September 11 R2 evidence: 41 catalogued objects present with matching sizes, 38 recorded hashes. These are historical HEAD checks, not fresh CP5 reads or full rehashes.
- Added reproducible offline `scripts/acceptance/cp5-restore.py`: all 35 SQL migrations, 83 tables and 410 schema objects compared after backup, deliberate source damage and isolated restore. Private defaults, audit protections, foreign keys, integrity and object hash/corruption detection passed. Synthetic data only; temporary fixtures removed.
- Recorded 100 local SQLite reads at concurrency four and eight sequential live HTTP samples. Correct public routes succeeded; first homepage/API responses took 4.594/3.759 seconds to first byte. Incorrect initial API slug returned two 404s and is explicitly retained as a sampling mistake.
- Saved `CP5-INFRASTRUCTURE.md`, recovery operator procedure and `evidence/CP5-{validation,restore,http}.json`.

## Verification and state

`node scripts/cloud-verify.mjs` passed Site identity, typecheck, lint, production build and **all 46 test files**. Lint: 68 existing warnings, zero errors. Focused six-file regression passed; direct executions additionally confirmed **28 cases** across recovery health, recovery integration and Academy media integration. Offline restore passed. Node 22.22.1; existing Linux dependencies reused.

Application source, migrations, lockfile, hosting identity and live DB/BUCKET unchanged. No deployment, infrastructure mutation, provider allocation, media import/publication, alert message or secret change. Live remains **version 74**. Current checkpoint adds only the acceptance script and documentation/evidence. The commit containing this handoff checkpoints CP5; no recursive self-hash is embedded.

## Remaining gates

Preserve CP1-01–04, CP2 release verification, CP3-01–05 and CP4-01–04 unchanged. CP5-01–04 in `CP5-INFRASTRUCTURE.md` require actual backup/managed recovery and retention evidence with named operators/RPO/RTO, fresh storage/provider acceptance, external alert delivery/host-loss rehearsal, and representative browser/video/network/application performance checks. External alerts are unconfigured. Live database overview is incomplete, so live migration state is not certified. The synthetic restore does not prove production disaster recovery or application capacity. Slow initial HTTP responses need investigation, not a guessed cause.

## Exact next task

Continue CP6 from `docs/testing/HANDOFF-CP5.md`. Complete only final regression and testing handoff: reconcile all open gates, distinguish testing blockers from explicitly accepted limits, prepare the frozen candidate and tester pack, and determine go/no-go. Apply the user's applicable release authorization through the existing supported Sites workflow only to validated source; do not infer approval from version 74 or this handoff. Obtain missing decisions as needed while completing independent work. Preserve test-only Stripe, private defaults, real editorial approval and original Site/DB/BUCKET. Save `HANDOFF-CP6.md`, update the checkpoint register, commit and stop. Never mark dependency-blocked acceptance passed.
