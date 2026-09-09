# TNGO TV next-step checkpoint — 9 September 2026

**Latest update:** Clerk DNS, SSL, mail and Google configuration are complete. Google remains test-user-only. Matching live keys are staged in environment revision 13; published Version 55 still uses revision 12. Owner explicitly designated zenas.capetown@gmail.com, but no production website user exists yet. Verified signup and subject binding precede activation/release. Read `docs/central-receipt-20260909.md` first. Legal product corrections have been delivered.

## Latest central receipt

Received START-ENGINES-20260909/05-tngo-tv.md in the existing task. SSL is now verified. Production website user count is zero; owner designation/verified signup is the current dependency. See `docs/central-receipt-20260909.md`. Legal destination is now available and corrections are prepared separately.

## Resume here

Continue the existing application in `/srv/ammosync/workspaces/tngo-tv-current`. Do not rebuild pricing, covers, private media or moderation. Preserve `.openai/hosting.json`, D1 `DB`, R2 `BUCKET`, publication decisions and Stripe test-only mode. Do not touch AmmoSync or LOKD.

User's personal signup walkthrough remains deferred. Real development-provider acceptance has been completed independently; do not make that walkthrough a prerequisite for unrelated work.

## Source and saved release

- Development source: `d73ac8110e469702339d98639cd4176b3bb29dc0` on `codex/backend-recovery-homepage` (a later checkpoint-only commit may follow).
- Existing native Sites source was fast-forwarded to `bb086c2eba1db3f1226bae66fbcb24d50aaa2147`; no history was reset or force-pushed.
- Both source trees matched `67e425cca38e02ad4165ae24f52831252ebc7c36` before packaging.
- Saved **Version 56**, ID `appgprj_6a8c3d1418188191a3467d4d3b44d2b5~appgver_aa95217721388191b35305618e72f0a6`.
- Archive `/tmp/tngo-release-validated.tar.gz` contains validated Worker output, hosting metadata and migrations through 0030. It was packaged with the Sites helper; the installed shell helper had CRLF line endings, so an otherwise unchanged temporary LF copy was used.
- **Version 56 is saved, NOT DEPLOYED. Public Version 55 and hosted environment revision 12 remain in place.** No live D1 migration, account reset, authentication activation or billing change was performed.
- Any native source credential from this run is short-lived; do not recover or print secrets. Obtain a new scoped credential if needed. Native checkout is `/tmp/tngo-native-release`.

## Completed evidence

Read `docs/clerk-release-acceptance-2026-09-09.md`.

- Complete verifier: 226 tests passed, plus type-check, lint with warnings and production build.
- Four real Clerk development accounts exercised actual browser sessions against isolated local D1 grants: owner, viewer, brand read-only and instructor. Role APIs, other-channel denial, read-only mutation denial and sign-out passed.
- Actual email/password form plus new-device email verification passed. Actual signup form, email verification, default Viewer role, account entry and sign-out passed using Clerk's documented test-email flow.
- Clerk's official test helper was necessary to bypass bot protection for the automated signup. No production bot protection was disabled. These checks do not prove real inbox delivery or production Google OAuth.
- Four labelled role-test users were deleted. Signup scripts removed their temporary signup users. No personal/pre-existing accounts were deleted.
- Role grants and owner binding existed only in `/tmp/tngo-release-acceptance`, an isolated source/database copy on port 5174. The original user preview at port 5173 was preserved.
- Reusable opt-in scripts are under `scripts/acceptance`. They require fresh dev credentials and an isolated Playwright installation; normal CI does not call providers.

## Concrete blockers, not completed claims

1. **Production Clerk:** Creation is complete and approved. Existing production instance `ins_3J5qUMgwc0DpFAylSOPf0YXvYw4` belongs to the existing TNGO application. Domain, SSL, mail and Google are now verified; see `docs/clerk-production-connection.md`.
2. **Management access:** No additional production-creation approval is needed. Owner completed DNS and Google configuration. Preserve test-user-only Google access; never recreate the instance.
3. **Hosted identity:** Published environment revision 12 has no Clerk configuration. Matching live keys are now staged in revision 13; activation and owner binding remain absent. Do not install development keys as production credentials. After production setup, move matching live keys directly into Sites secret settings and verify the correct domain. Use `TNGO_CLERK_ENABLED=true` only for validated activation.
4. **Production owner:** Explicitly designate a verified production owner/operations subject and bind `TNGO_CLERK_OWNER_USER_ID`, with an active owner membership. Never promote a temporary test user, the first signup, or an email match alone. An approved operations identity can be used; the user's personal walkthrough can remain deferred.
5. **Real media:** Hosted Stream account/customer settings exist, but the API token is write-only in Sites, unavailable to this isolated runtime. Wrangler has no authenticated session. No real private video upload/encode/review/playback happened in this run. Provide the existing TNGO Stream credential through authorized test-runtime secret settings, or exercise the workflow through the authenticated hosted application after identity activation. Never paste keys into chat or borrow another application's access.
6. **Content classification:** No automated video-content classifier is connected. Stream technical checks are not content classification. Manual owner decisions and quarantine remain mandatory.

## Next actions

- Owner/operator terminal: SSH to `ammosync@41.222.36.225`, enter the TNGO project directory, and complete the approved `clerk deploy` interactive setup for `tngotv.com`. Use Clerk-generated DNS records and owner-provided Google OAuth credentials. Then run `clerk deploy status` to verify readiness. Do not guess DNS targets.
- Re-assess hosted production keys/domain and approved owner binding using the metadata-only release-readiness assessor.
- Use the existing publication authorization and supported Sites deployment workflow to release the saved validated version once its identity dependencies are ready. Preserve audience and test billing. Do not deploy the current source with absent Clerk settings: public sign-in would display registration unavailable.
- Test real private technical media without publishing fixture courses: reserve/upload, process, inspect technical findings, record human review, attach, and verify entitled playback plus denied unauthorized playback. Record actual provider evidence separately from fixture tests.
- Update this checkpoint and readiness checklist with the deployment result and remaining dependencies.
