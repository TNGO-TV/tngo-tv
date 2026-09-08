# Clerk customer accounts

## Implementation

The existing Site, D1 and R2 bindings are preserved. The customer routes are `/sign-up`, `/sign-in`, `/account` and Academy learner pages/APIs. Registration uses Clerk's React components and the official backend SDK. Runtime publishable configuration is passed explicitly from the server; the secret key is never passed to React or embedded in the build.

Clerk authentication runs at the Worker boundary only for customer routes. Session tokens are verified by the SDK and checked against the configured issuer and exact allowed origins. Only active sessions with a matching, non-banned/non-locked profile and verified primary email become a customer principal. Pending sessions are rejected. Request-scoped AsyncLocalStorage carries identity without trusting new client-supplied identity headers. Personalised responses are no-store; navigation supports Clerk's handshake redirects and API mutations never redirect to the handshake.

Customer account IDs are `clerk:<Clerk user ID>`. No existing purchases, enrollments, owner roles, brand memberships or instructor privileges are assigned by matching email. Existing ChatGPT access remains available, and the account page signs out the Clerk session before switching back to the existing account. A failed Clerk session cannot silently fall back to another signed-in identity. Studio and machine endpoints continue using their existing authentication.

Clerk handles registration and sign-in; the first account page exposes identity, library access and sign-out. Account linking and email-change migration are not included. Existing Academy records bind both account ID and email: changing the primary Clerk email requires a separately verified reconciliation to retain access to prior purchases. Do not claim automatic portability or automatically merge records. Instructor and brand onboarding stay in the existing Studio workflow.

## Hosted configuration

Use the owner's existing TNGO Clerk application. Do not create a replacement application or reuse another project's credentials.

In TNGO's hosted environment settings:

- `CLERK_PUBLISHABLE_KEY`: the selected instance's publishable key; not secret.
- `CLERK_SECRET_KEY`: the same instance's secret key; mark it secret.
- `TNGO_CLERK_ENABLED`: explicit `true` only when ready for activation; otherwise `false` or absent.

Never put the secret in task text, source, command arguments, browser storage or Git. Hosted environment changes take effect on deployment. Missing, malformed or mismatched test/live keys keep Clerk disabled. Local build and test need no production secrets.

Configure email registration with verified email in the Clerk dashboard. Use development keys for initial integration acceptance. Production requires the application's production instance and its Clerk-provided domain/DNS setup for `tngotv.com`. Copy DNS records from that application's dashboard; never guess record targets. The integration allows token parties from `https://tngotv.com` and the existing generated Site origin `https://tngo-tv.zenas-capetown.chatgpt.site`. The custom domain is the customer entry point; the generated origin may require additional Clerk domain configuration and is not claimed accepted merely because it is allowlisted. Test keys additionally permit exact localhost/127.0.0.1 HTTP origins for local testing.

The existing application has no Clerk management connector. Owner dashboard access is needed to select the instance, complete production DNS configuration and provide the keys through protected hosted settings. Stripe remains test-only.

## Acceptance

Run `node scripts/cloud-verify.mjs`. The Clerk integration tests exercise actual SDK RSA JWT verification with local fixture keys, plus issuer/origin checks, expired/forged credentials, pending sessions, verified email, banned/locked accounts, handshake handling, concurrent identity isolation, legacy access and CSRF rejection.

Before calling the hosted integration active:

1. Verify the selected hosted configuration and Clerk instance/domain readiness.
2. Deploy validated source through the existing Sites workflow with applicable publication authorization.
3. Complete a real registration, email verification, sign-out and return sign-in in the selected Clerk instance.
4. Verify the customer can enter their own Academy library; check a second account cannot access their enrollment or purchase.
5. Confirm existing owner/Studio access and legacy learner access still work.
6. Test recovery/sign-in on South African and international connections. Session verification may fetch Clerk keys; signed-in customer requests also retrieve the verified profile from Clerk. No latency targets are claimed measured yet.

For rollback, set only `TNGO_CLERK_ENABLED=false` and redeploy the last validated source. Preserve Clerk users and all existing database records. Never delete purchased content or identity records as a rollback shortcut.

## References

- [Clerk React quickstart](https://clerk.com/docs/react/getting-started/quickstart)
- [Backend request authentication](https://clerk.com/docs/reference/backend/authenticate-request)
- [Clerk environment variables](https://clerk.com/docs/guides/development/clerk-environment-variables)
- [Cloudflare Workers best practices](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/)
