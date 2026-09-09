# Clerk and release acceptance — 9 September 2026

Continued the pricing and moderation milestones at 270d3c8; neither was rebuilt. The user’s personal signup walkthrough remains deferred. The test environment is an isolated copy of this application, with separate simulated D1/R2, loopback port 5174, and the same dedicated TNGO Clerk development instance. The ordinary preview on port 5173 was preserved.

## Real provider evidence

Four labelled temporary Clerk development accounts were created through Clerk's Backend API. Real browser sessions were established using single-use Clerk sign-in tickets. Role grants and the explicit test owner binding existed only in the isolated local database/runtime. No production permissions or user accounts were changed.

| Account | Account entry | Owner inventory | Course Studio API | Other brand artwork | Sign out |
| --- | --- | --- | --- | --- | --- |
| Test owner | 200 / Platform owner | 200 | 200 | 200 | 401 afterwards |
| Viewer | 200 / Viewer | 403 | 403 | 403 | 401 afterwards |
| Brand read-only | 200 / Brand team | 403 | 403 | 403 | 401 afterwards |
| Instructor editor | 200 / Instructor team | 403 | 200 | 403 | 401 afterwards |

The read-only brand account could read its own artwork (200) but could not POST artwork (403). Assertions ran in the reusable `scripts/acceptance/clerk-browser.mjs` harness.

The normal email/password sign-in form also passed. Clerk requested a new-device email challenge; its documented development test-email code completed that challenge. The account API returned Viewer / 200 and clicking Sign out returned 401. A separate real signup-form run created an email-verified Viewer, entered Account, signed out, and removed only its temporary signup account.

Signup automation initially stalled on bot protection. Clerk's official `@clerk/testing` helper resolved the test setup; production bot protection was not disabled. The test OTP and testing token demonstrate development-provider behavior, not delivery to a real email inbox, Google OAuth acceptance, or production sign-in.

Sources: [Clerk testing workflow](https://clerk.com/docs/guides/development/testing/overview), [test-email behavior](https://clerk.com/docs/guides/development/testing/test-emails-and-phones), [production deployment requirements](https://clerk.com/docs/guides/development/deployment/production).

## Provider and release findings

Subsequent approved production setup: see `docs/clerk-production-connection.md`. The instance now exists; DNS and Google configuration remain pending. The earlier not-started/approval observations below are historical.

- Dedicated app remains `app_3J5FDk6kQfWbfofchl1ZticbuWz`; development instance `ins_3J5FDnRKlX7UDTthUaMLtFKLLA1`.
- Authenticated `clerk deploy status`: `not_started`, no production instance, no domain, no production DNS records yet. The CLI explicitly requires an interactive `clerk deploy` to create/configure production.
- Sites environment revision 12 has no Clerk keys or activation/owner binding. Development keys were not installed as production credentials.
- Existing hosted Stream account/customer configuration is visible, but the Stream API token is write-only and unavailable for local retrieval. The Cloudflare CLI has no authenticated session. Therefore no real video upload, processing, review or authorized playback is claimed in this acceptance run. The hosted token was preserved.
- Missing Stream configuration now returns actionable HTTP 503 before reserving an upload, with regression coverage. This is an application behavior test, not a provider upload.
- Automated video-content classification remains unconnected. Stream technical identity/encode/privacy checks remain distinct from content classification.

## Concrete release dependencies

1. In the existing TNGO project, complete interactive `clerk deploy` for **tngotv.com**. It must target this existing application. Use Clerk's exact generated DNS records and the owner's Google OAuth credentials; do not invent either or use another application's settings.
2. Verify `clerk deploy status` reports the intended production instance/domain ready. Pull that instance's matching live keys directly to authorized hosted secret settings; set `TNGO_CLERK_ENABLED=true` only for the validated activation.
3. Explicitly designate and verify a production owner/operations subject, then bind `TNGO_CLERK_OWNER_USER_ID`. Temporary development accounts must never become the production owner. This can be an approved operations identity; it does not require using the owner's personal walkthrough account.
4. Make the existing TNGO Stream credential available through an authorized isolated test environment, or run the media acceptance through the authenticated hosted application after identity activation. Do not paste secrets into chat. Upload a labelled private technical test clip and prove processing, independent manual review, attachment and authorized/denied playback. Do not publish fixture courses.
5. Recheck release readiness, apply the hosted configuration and deploy the saved validated source through Sites. Preserve manual publication and test-only Stripe. No live account reset or billing activation is included here.

An automatic approval review rejected an unqualified Clerk deployment command because it could change live authentication. No production setup was attempted through an alternative route. Read-only status checks and development tests proceeded independently. Production activation still requires the specific setup approval/action above.

## Reusable acceptance tools

The scripts under `scripts/acceptance` are opt-in provider tests, not part of CI's provider-free suite. Supply a freshly pulled development credential file and private state directory explicitly. `development-accounts.mjs create` provisions labelled test users; `cleanup` refuses to delete unlabelled accounts. Use only an isolated local copy/database, never production grants. `clerk-browser.mjs`, `clerk-password.mjs` and `clerk-signup.mjs` require an isolated Playwright installation through `TNGO_PLAYWRIGHT_MODULE`; signup additionally uses `TNGO_CLERK_TESTING_MODULE`. Logs and result JSON contain assertions, not keys or session tokens. Private runtime/account files must be removed after cleanup.

The metadata-only release assessor requires a ready TNGO production domain, matching hosted live keys, an explicit production owner, and successful development browser acceptance. Presence of key names or passing fixture tests alone is insufficient.

## Final local verification

The complete verifier passed all 226 tests, type-check, lint with warnings, and production build. The four labelled role-test accounts were deleted successfully from the development provider after the checks. Signup-test users were removed in their test cleanup. Existing/personal users were not deleted. Real provider evidence is limited to Clerk development; role data was local simulated D1, not production grants.
