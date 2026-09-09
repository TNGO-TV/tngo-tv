# Central assignment receipt and current acceptance

Received and acted on `/srv/ammosync/checkpoints/START-ENGINES-20260909/05-tngo-tv.md` in the existing TNGO task. Reconciled newer owner actions before proceeding.

## Completed with real provider evidence

- Clerk status now reports complete DNS, SSL, mail and Google for existing production instance `ins_3J5qUMgwc0DpFAylSOPf0YXvYw4` and domain `tngotv.com`.
- Owner intentionally retains Google test-user restrictions. This supersedes earlier instructions to set Google public production mode.
- Fresh production keys pulled from the existing application passed live-prefix and decoded-domain checks. An authenticated production user-list request succeeded and returned **zero website users**. This is not an account reset and does not count dashboard administrators.
- Matching `CLERK_PUBLISHABLE_KEY` and secret `CLERK_SECRET_KEY` were saved in Sites environment revision **13**. Activation and owner binding remain absent; unrelated settings preserved. The private temporary key file was removed.
- Owner explicitly designated **zenas.capetown@gmail.com** for website owner access. No production user exists yet; signup and primary-email verification must precede subject binding and active owner membership. Do not manufacture verification or infer owner access from first signup.
- Saved Version 56 provenance remains `bb086c2eba1db3f1226bae66fbcb24d50aaa2147`. No new source archive, migration or deployment occurred. Published Version 55 still uses revision 12.

## Actual HTTP behavior and limits

HTTPS requests completed certificate validation, but automated requests to `accounts.tngotv.com/sign-in` and `www.tngotv.com/` returned 403. The old website `/sign-in` returned 404. These responses do not prove successful account entry or application role denial. Clerk's readiness message is not evidence of a TNGO application deployment.

## Next production acceptance

1. Owner creates the designated account at `https://accounts.tngotv.com/sign-up`, using the approved Google test user or email verification. Refresh provider inventory; check exact email, primary verification, banned/locked flags and subject ID before binding.
2. Add explicit owner subject and active membership using existing authorized workflow; stage activation, assess readiness, release validated Version 56 through Sites and record the exact deployment/environment revision.
3. Test real login, account role, sign-out and scoped denial using designated users. Preserve real production receipts separately from the earlier passing development tests.
4. With authenticated private Studio access, upload a labelled private technical video, record actual provider IDs/status/findings, complete human review and draft attachment, then prove entitled playback and denied unauthorized access. Do not publish fixture courses. Replacement checks and bounded retry retain their existing implementation; real provider coverage remains unperformed.

Google configuration is verified, not a completed end-user Google login. No real private Stream test has run. Automated content classification remains unconnected; technical processing is not content approval. Stripe stays test-only.

## Resolved setup failure and reusable procedure

The missing DNS record and pending certificate prevented Clerk readiness. Owner added the exact generated CNAME records with DNS-only status; subsequent Clerk status confirmed all domain checks complete. Reuse: check the existing instance and provider-generated records, compare DNS, then inspect DNS/SSL/mail/Google status individually. Do not recreate the instance or assume local resolver caches are authoritative over provider verification. Applied again on this central receipt: SSL moved from pending to complete without further DNS mutation.

Credentials procedure: pull a fresh private file for the exact app/instance, validate live key mode and decoded domain, make a minimal authenticated provider request, transfer directly to secret settings without logging values, and remove the temporary file. Applied here; zero users correctly blocked automatic owner binding.

Legal CURRENT-HANDOFF.md and IMPLEMENTATION-HANDOFF.md were read. Product corrections are supplied as a separate file; all Legal drafts remain unapproved. Unknown operator incorporation, state coverage, retention and commercial choices remain unresolved.
