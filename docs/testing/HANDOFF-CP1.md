# CP1 handoff — account checks saved; live acceptance gates remain

## Completed

- Reconciled clean baseline `dcdebab96196194902bfda8924d7079661ee259a` against existing live Site version 74 and unchanged DB/BUCKET identity.
- Verified current Clerk production readiness and email/password/session configuration through authenticated read-only CLI calls. Existing owner is verified, password-enabled and unlocked; no fresh owner session claimed.
- Checked live anonymous account entry, Studio redirects, four private API denials and Google navigation to its real login page.
- Verified isolated role, return-to, JWT/session, revocation and failure behavior; documented the repeatable local setup and limitations of the older provider harness.
- Updated only CP1 routes in `route-coverage-20260913.csv`. Saved `CP1-ACCOUNTS.md` with account paths, live test script and priority-labelled acceptance issues; sanitized evidence is `evidence/CP1-20260913.json`.

## Verification and state

`node scripts/cloud-verify.mjs` passed identity, typecheck, lint, production build and all 43 test files. Focused authentication run passed three files. Lint: 68 warnings, zero errors; build retains punycode/large-chunk warnings. Existing Linux dependencies and Node 22.22.1 used; lockfile unchanged.

Documentation/evidence changes only, checkpointed with Git message `Document CP1 account and environment readiness evidence`. No application changes, deployment, production grants, account creation, configuration changes, content publication or payment activity. Live remains version 74. The checkpoint commit containing this file is the source handoff; no recursive self-hash is embedded.

## Unresolved gates

The owner clarified that the experience must behave as live for continuing use. Both internal and external testing remain required. **Full live account readiness is not yet passed.**

Carry CP1-01 through CP1-04 from `CP1-ACCOUNTS.md` to CP6: normal production email/password and real inbox verification/recovery; actual sign-out/return-to acceptance; Google tester eligibility and consent callback; named role-specific hosted account/grant acceptance. Prior ticket and development OTP results remain historical. Recovery has no link on the initial form; its account-specific next step was not submitted or verified, so do not label it broken or passed. No credentials or codes are requested in task text.

## Exact next task

Continue CP2 from `docs/testing/HANDOFF-CP1.md`. Complete only sitemap and visitor journeys: human-readable sitemap, XML sitemap/robots, public-route navigation and indexing checks, and fixes for broken links/routes. Preserve all CP1 acceptance gates for final readiness; do not repeat identity creation or owner designation. Verify changes, save `HANDOFF-CP2.md`, update the checkpoint register, commit, then stop.

CP1 stops here as requested. No new task was created and CP2 was not started.
