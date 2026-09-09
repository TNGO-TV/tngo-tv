# Clerk customer accounts

## Implementation

The existing Site, D1 and R2 bindings are preserved. Clerk covers `/sign-up`, `/sign-in`, `/account`, Academy learner routes, Studio, brand/channel and course workspaces, their APIs, and owner approval of TV devices. Registration uses Clerk's React components and the official backend SDK. Runtime publishable configuration is passed explicitly from the server; the secret key is never passed to React or embedded in the build.

Clerk authentication runs at the Worker boundary for these interactive account and workspace routes. Machine recovery and provider webhook endpoints retain their dedicated authentication. Session tokens are verified by the SDK and checked against the configured issuer and exact allowed origins. Only active sessions with a matching, non-banned/non-locked profile and verified primary email become a customer principal. Pending sessions are rejected. Request-scoped AsyncLocalStorage carries identity without trusting new client-supplied identity headers. Personalised responses are no-store; navigation supports Clerk's handshake redirects and API mutations never redirect to the handshake.

Customer account IDs are `clerk:<Clerk user ID>`. No existing purchases, enrollments, owner roles, brand memberships or instructor privileges are assigned by matching email. When Clerk is enabled, these routes do not fall back to hosted ChatGPT identity, including for signed-out requests. The previous-account wording has been removed. Owner access requires an explicitly configured `TNGO_CLERK_OWNER_USER_ID` matching the verified Clerk subject, plus the existing active owner membership; bootstrap additionally requires the configured owner email and no active owner. Brand/instructor privileges still require approved workspace memberships bound to the exact account ID and email. Legacy authentication remains only when Clerk is disabled.

Clerk handles registration and sign-in; the account page exposes identity, library access, sign-out, account type and permitted workspace links from `/api/account/access`. Hiding a link is not authorization: server-side role checks remain mandatory. Account linking and email-change migration are not included. Existing Academy records bind both account ID and email: changing the primary Clerk email requires a separately verified reconciliation to retain access to prior purchases. Do not claim automatic portability or automatically merge records. Instructor and brand onboarding stay in the existing Studio workflow.

## Hosted configuration

Use the owner's existing TNGO Clerk application. Do not create a replacement application or reuse another project's credentials.

In TNGO's hosted environment settings:

- `CLERK_PUBLISHABLE_KEY`: the selected instance's publishable key; not secret.
- `CLERK_SECRET_KEY`: the same instance's secret key; mark it secret.
- `TNGO_CLERK_ENABLED`: explicit `true` only when ready for activation; otherwise `false` or absent.
- `TNGO_CLERK_OWNER_USER_ID`: the explicitly approved owner's verified `user_...` subject from this exact instance. Do not infer ownership from signup order or email alone.

Never put the secret in task text, source, command arguments, browser storage or Git. Hosted environment changes take effect on deployment. When activation is absent or explicitly false, legacy mode remains available. When `TNGO_CLERK_ENABLED=true`, missing, malformed or mismatched test/live keys return a non-cacheable 503 on protected routes; they never silently restore legacy access. Public routes, recovery jobs and provider webhooks retain their independent handling. Local build and test need no production secrets.

Configure email registration with verified email in the Clerk dashboard. Use development keys for initial integration acceptance. Production requires the application's production instance and its Clerk-provided domain/DNS setup for `tngotv.com`. Copy DNS records from that application's dashboard; never guess record targets. The integration allows token parties from `https://tngotv.com` and the existing generated Site origin `https://tngo-tv.zenas-capetown.chatgpt.site`. The custom domain is the customer entry point; the generated origin may require additional Clerk domain configuration and is not claimed accepted merely because it is allowlisted. Test keys additionally permit exact localhost/127.0.0.1 HTTP origins for local testing.

The owner supplied Clerk CLI instructions selecting application `app_3J5FDk6kQfWbfofchl1ZticbuWz`. The official CLI is installed under the user's local prefix. Run `clerk init --app app_3J5FDk6kQfWbfofchl1ZticbuWz` only after CLI authentication completes, then `clerk doctor`. Do not create an accountless or replacement application. Do not read/print existing environment files. Inspect initializer source changes against the preserved implementation before accepting them.

This repository runs Vinext on Cloudflare. The installed Vinext compatibility checker marks `@clerk/nextjs` partial: middleware and client components work, while server-component `auth()` requires a work-in-progress shim. The integration uses `@clerk/react` for all browser controls and the backend SDK at the Worker boundary, avoiding server-component auth() and Next SDK server-action dependencies in browser bundles. The provider lives inside the document body. The SDK proxy matcher includes /__clerk/:path* once, after the API matcher, without intercepting ordinary Studio or machine authentication. If the CLI emits Next.js middleware/proxy code, reconcile it with this runtime and include its required `/__clerk/:path*` matcher when that proxy is actually used; do not add an inert proxy file or silently replace the Worker.

CLI browser login on this VPS uses a temporary loopback callback. A browser on another computer needs an SSH local forward for the exact callback port printed by the current login invocation. That port/link expires with the login process and must not be treated as permanent setup. Never expose the callback listener publicly or paste OAuth codes into chat. Stripe remains test-only.

## Acceptance

Run `node scripts/cloud-verify.mjs`. The Clerk integration tests exercise actual SDK RSA JWT verification with local fixture keys, plus issuer/origin checks, expired/forged credentials, pending sessions, verified email, banned/locked accounts, handshake handling, concurrent identity isolation, legacy access and CSRF rejection.

Before calling the hosted integration active:

1. Verify the selected hosted configuration and Clerk instance/domain readiness.
2. Deploy validated source through the existing Sites workflow with applicable publication authorization.
3. Complete a real registration, email verification, sign-out and return sign-in in the selected Clerk instance.
4. Verify the customer can enter their own Academy library; check a second account cannot access their enrollment or purchase.
5. Bind the approved owner subject and verify Studio/operations access, then verify viewer, brand, instructor, read-only and revoked accounts against real sessions. Confirm old hosted identities cannot access Clerk-protected routes. Complete the approved legacy-account/device reset before calling the cutover fresh.
6. Test recovery/sign-in on South African and international connections. Session verification may fetch Clerk keys; signed-in customer requests also retrieve the verified profile from Clerk. No latency targets are claimed measured yet.

For rollback, set only `TNGO_CLERK_ENABLED=false` and redeploy the last validated source. Preserve Clerk users and all existing database records. Never delete purchased content or identity records as a rollback shortcut.

## References

- [Clerk React quickstart](https://clerk.com/docs/react/getting-started/quickstart)
- [Backend request authentication](https://clerk.com/docs/reference/backend/authenticate-request)
- [Clerk environment variables](https://clerk.com/docs/guides/development/clerk-environment-variables)
- [Cloudflare Workers best practices](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/)

## Checkpoint — 9 September 2026

The complete verifier passed all 34 test files, including 11 Clerk security/integration cases. Existing image-element and large-bundle warnings remain. Homepage, registration and account routes returned HTTP 200 on the local preview with Clerk disabled. These checks do not prove a real Clerk registration. CLI authentication is pending the owner's browser callback; init and doctor have not run. No Clerk keys or activation flag have been added to hosted settings, and this account change has not been published. The existing public release remains Version 55.

## Dedicated TNGO application correction

The owner created and selected a dedicated application named **TNGO TV**, ID `app_3J5FDk6kQfWbfofchl1ZticbuWz`. The CLI project link and local development environment were refreshed with this exact application after successful owner OAuth login. `clerk doctor` verified this application and development instance `ins_3J5FDnRKlX7UDTthUaMLtFKLLA1`; production is not configured. The earlier application link is superseded. LOKD was not modified. Hosted TNGO runtime has not received Clerk keys or activation.

## Runtime acceptance before first user signup

The CLI installed `@clerk/nextjs` 7.9.1. Its provider and hooks are used inside a client boundary under `<body>`. Real local rendering found a CommonJS `require()` call in the Next.js SignIn/SignUp routing wrappers, so those two controls use the official `@clerk/react` 6.15.1 components directly with hash routing. This avoids modifying dependencies or weakening server authentication. The backend SDK remains 3.17.1.

Real Workers execution also required using `Headers.getAll("Set-Cookie")` where Node uses `getSetCookie()`. A regression test covers preserving separate cookies, including commas in expiry dates. Registration and sign-in subsequently returned HTTP 200 with the new application's development keys active locally. Keys were fetched by the CLI into ignored mode-0600 `.dev.vars`; no existing environment file was printed or read by the agent. The local preview requires the user's browser to reach the same loopback origin through SSH forwarding. Real signup, email verification and production activation remain pending.

Final verification after the dedicated-application and runtime fixes passed: Site identity, type-check, lint, production build and all 34 test files (12 Clerk integration/security cases). Preview remains local and the public Site remains unchanged.

## Browser runtime correction

The first real browser attempt exposed an additional Next.js SDK incompatibility: the provider's server-action dependency pulled `node:async_hooks` into the browser and failed with `AsyncLocalStorage is not a constructor`. All customer browser controls and the provider now use the official framework-independent `@clerk/react` SDK. Server verification remains in the Worker; the CLI-installed Next SDK is used only for its isolated proxy support. The local preview dependency cache was refreshed on the same port. The complete verifier passed again; a new built-browser-bundle regression check also passes and rejects this server-only dependency. Browser logs subsequently show Clerk loading its development instance, with no repeat of the constructor error. User confirmation of the registration form remains required.

## Account and permissions audit — 9 September 2026

The user confirmed the rendered signup form. At the account-reset inventory, the dedicated TNGO TV development application had zero Clerk users. Live D1 inspection returned zero channel memberships, invitations, enrollments and checkout orders, and one active TV device. The bounded database overview did not expose organization memberships, so their count has not been established. No production accounts, organization memberships or device records have been deleted or revoked. The reset is not complete; establish the replacement owner and explicitly remove/revoke remaining TNGO account access without deleting editorial/media content. Other applications were not touched.

Automated validation passed Site identity, type-check, lint, production build and all 35 test files. The 15 Clerk integration cases include real SDK token verification and an actual migrated-SQLite permission matrix for explicit owner binding, cross-channel denial, read-only membership, instructor editing, exact account-ID matching and revoked membership. These checks do not replace signed-in browser acceptance of every workspace.

All 27 existing migrations were applied to the local simulated D1 binding only, using the preview's placeholder database ID and `.wrangler/state` persistence. Local signup returns 200, the unauthenticated account-access API returns 401, and Studio redirects to sign-in. The owner subject is not yet configured: a real owner registration is the next acceptance step. Clerk production setup, hosted activation, live reset and publication remain pending; the public release is still Version 55.

## Deferred signup follow-up

The owner deferred signup while other work continues. Clerk cookie authentication now also covers the authenticated TV catalogue, playback-session and progress APIs. Their Authorization header remains reserved for existing opaque TV device tokens, verified against active, unexpired D1 device records. Device-only requests bypass Clerk network calls and cannot use legacy hosted browser identity. Browser mutations require same-origin evidence. The retired owner-only source endpoint also passes through Clerk authentication. Public media routes retain their existing publication/session controls.

See `docs/account-cutover-checklist.md` for the remaining reset sequence, the separate playback-session revocation requirement and the email-keyed legacy viewing-history limitation. No production reset, owner assignment or publication was performed during this follow-up.

## Configuration failure and account-type checks

Protected routes now fail closed when Clerk activation is requested but configuration is invalid. Regression cases verify that old owner headers cannot bypass this failure and that independent public, recovery and webhook paths continue. The migrated-SQLite role matrix also executes the account-access API itself: owner, brand viewer, instructor editor, unprivileged and revoked accounts receive the expected account type and workspace links, and signed-out requests are rejected. Real user acceptance remains pending.

## Automated acceptance update — 9 September 2026

Real development-provider signup, email verification, password sign-in/new-device challenge, sign-out and four-account role separation now pass in an isolated browser/local-D1 environment. The owner's personal walkthrough remains deferred. See `docs/clerk-release-acceptance-2026-09-09.md` for evidence, cleanup, exact production configuration dependencies and release status. Production Clerk is not yet provisioned; temporary development users were not promoted or installed as production owners.
