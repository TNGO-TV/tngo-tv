# Release follow-up evidence — 9 September 2026

Resumed from `8f97d30` with a clean working tree. This follow-up changes documentation only; application source, lockfile, billing and publication controls are unchanged.

## Real provider observations

- Authenticated Clerk status: same production instance `ins_3J5qUMgwc0DpFAylSOPf0YXvYw4`, domain `tngotv.com`, `complete: false`, `domain_pending`; DNS/SSL/mail pending and Google pending.
- Resuming the CLI recognized creation and domain as completed. Its Google walkthrough supplied the exact origins and callback now recorded in the connection checklist. Paused before credential entry; no instance recreation or Google credential mutation occurred.
- Public DNS: all five saved Clerk CNAME names returned ENOTFOUND. Wrangler 4.92.0 reports unauthenticated. No DNS or Google management connector is callable.
- Sites confirms saved Version 56 with source `bb086c2eba1db3f1226bae66fbcb24d50aaa2147`, 223 archived files, 59,934,720 bytes, provider archive hash `sha256:cfa0e09ac832284110963105b5b172ce06ac9082ccfa3dd9e4e5a3f52b1cf24d`.
- Local compressed archive SHA256 is `6956f82201953a40360701c1b74afdb479f3ee01f62ea71c75a8886b0d256dcf`. This is a different representation/hash from the provider archive metadata; byte equality is not claimed.
- Source diff from the validated development commit `d73ac8110e469702339d98639cd4176b3bb29dc0` contains documentation only. The prior 226-test/typecheck/lint/build acceptance remains applicable; no new application tests were run for documentation changes.
- Sites hosted environment remains revision 12, with no Clerk keys, activation or owner binding. Existing Stream/test-Stripe settings were preserved.
- Existing publication `appgdep_6aa08c471cc48191bc479458e615ed05` remains succeeded for Version 55. No new deployment or D1 migration was attempted.

## Actual public behavior

At approximately 14:13 UTC, unauthenticated Python HTTP requests returned 403 for homepage, signup, sign-in and tested APIs. Subsequent curl checks reached homepage with 200, `/sign-in` with 404 and body `Not Found`, `/sign-up` with 404, and `/api/account/access` with 404. These client-dependent results do not establish a root cause for the first 403s.

Account entry on the public domain is not proven working. A missing route is not authorization enforcement; no production denied-access acceptance is claimed. Do not confuse the successful historical Sites deployment status or local development acceptance with successful current production sign-in.

## Readiness and next verification

Production creation and development browser acceptance pass the metadata readiness gate; completed domain/Google setup, matching hosted live keys and explicit production owner binding fail. Version 56 remains saved, not deployed, in accordance with the user's account-entry condition.

Complete the consolidated access checklist in `clerk-production-connection.md`, then recheck metadata and archive/source provenance before deployment. Prove production email/Google entry, sign-out, scoped roles and protected routes after activation. Run the real private-media sequence with labelled private technical media and human review; capture provider job/upload/version references and entitled/denied results. No real Stream acceptance was possible in this follow-up, and no fixture is represented as a provider test. Automated content classification remains unconnected.

Lessons: production creation is distinct from domain/OAuth readiness; callback values can be obtained from the existing provider CLI without guessing; public 404/403 responses cannot certify login or role separation; write-only hosted secrets are not a local test connection. Do not repeat production-creation approval or recreate the instance.

The concise Legal brief is ready in `legal-document-list.md`; direct delivery is not claimed because the Legal destination is unavailable. Unknown incorporation, territorial coverage and commercial choices remain explicit.
