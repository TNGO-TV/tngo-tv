# Safe test deployment and approved bootstrap

The owner approved the safe test workflow and authenticated mode check, then
explicitly approved completing the bounded bootstrap described in Command's
24 October 2026 report. Production release remains owner-only.

## Why the bootstrap is needed

PR #37 removed token generation, secret/settings writes and account/setup writes
from normal test deployment. Both integration verification jobs passed at
155d68f78bd499c637bcfae4c187842f98a9e940, but run 40080434371 stopped with
`TEST_MODE_OPAQUE` before migrations/deployment. Cloudflare metadata does not
expose secret-valued settings; their names cannot prove test/live mode. The new
Studio-owner endpoint was not installed on the old Worker, and the workflow had
no owner session. Repeating that check or moving credentials to plaintext would
not solve the dependency safely.

## Normal workflow order

1. Verify the immutable integration SHA with Node 22.23.4. Refuse a changed
   checkout or superseded integration head.
2. Build once and generate configurations restricted to `tngo-tv-test`, its
   pinned D1/R2, `tngotv.com` and its verified workers.dev origin. Preserve
   existing variables/secrets. Read the account and Worker metadata using the
   existing deployment credential; reject denied access, ambiguity, duplicate
   bindings or foreign storage without retries.
3. Deploy a **code-only bootstrap wrapper**, without migrations. It returns 503
   for all application/static requests and skips scheduled handlers. Application
   modules are not loaded. Static routing runs the wrapper first during bootstrap. Final activation restores
   ordinary asset-first delivery, preserving the existing bindings; only the
   attestation path must precede static routing.
4. Authenticate `GET /_tngo/test-mode-attestation` using the existing Cloudflare
   deployment credential, validated by a GET for the pinned account/Worker.
   This is the explicitly approved machine-authentication exception. The
   credential is sent only via HTTPS Authorization to the verified test origin
   and Cloudflare API; it is never put in generated code, settings, URLs, receipts
   or application logs/handlers. No new credential/session is created.
5. Inspect the existing settings inside the Worker and return only mode booleans,
   candidate SHA, build digest, phase, a fresh challenge nonce and timestamp.
   The client validates the exact receipt shape, 30-second freshness, challenge
   and candidate/build identity. It checks the sole 100% active deployment
   version before and after the request, plus storage metadata. Unsafe or
   unknown modes stop the workflow. Confirm the homepage and a real static
   asset both return 503.
6. Recheck the integration head and runtime attestation, apply only the existing
   pinned test D1 migrations, re-attest, and deploy the same candidate in active
   mode. Its runtime guard still checks modes before every application or
   scheduled invocation. Verify the deployed identity again and require HTTP
   200 from the test homepage. This proves deployment availability only.

The bootstrap deliberately makes the test site temporarily unavailable. If a
check fails before final activation, it remains closed; there is no alternative
route, secret rewrite, version deletion or automatic rollback. A failure after
migrations is reported distinctly from an earlier refusal. External settings
changes are not an atomic transaction with deployment; version/storage rechecks
and the persistent runtime guard narrow that race, rather than claiming to lock
other administrators out.

`GET /api/studio/test-mode-attestation` retains its existing verified Studio
owner-context/membership authorization. Caller-supplied identity headers still
cannot authorize it. No unrelated authentication or reviewer control changes.

## Validation and limits

Regression tests exercise closed/lazy application loading, scheduled work,
invalid authority, redacted errors, storage and origin isolation, replay/clock/
SHA/version failures, asset interception, preserved configuration and the actual
orchestrator's ordering. Failure injections prove that unsafe receipts, stale
candidates or asset bypass cannot reach migrations, and that post-migration
failure cannot activate the application. The workflow shell delegates only its
pinned candidate/config to this orchestrator. Wrangler dry-run checks the real
built artifact without deployment.

Exact local/CI outcomes and hosted receipts belong in the PR and Command report.
Mode safety is not provider health, populated Figma acceptance, successful
customer journeys, app/device acceptance, soak completion or release approval.
Existing auxiliary marker jobs remain prohibited. Production/release/cleanup
workflows, Boston, live payments and credential/settings changes are excluded.

## Provider contracts consulted

- [Wrangler deployment options](https://developers.cloudflare.com/workers/wrangler/commands/workers/)
- [Static assets and Worker-first routing](https://developers.cloudflare.com/workers/static-assets/binding/)
- [Worker deployment versions](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/deployments/)
- [Worker invocation logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)
- The installed Wrangler SDK also confirms the settings and deployments GET
  paths and the `Current Version ID` deployment output used here.
# Attestation denial observed on 24 October 2026

Integration `16efeee3f26ea16e6645f9085ce825cf72cdae2f` passed both Verify and the normal test workflow's exact-candidate verification (3,850 passed, zero failed, 23 skipped). Test workflow `40087539914`, deploy job `120857344444`, deployed closed bootstrap version `fae9e5a2-ad6b-41ba-9b48-8d14cba34c65` at 11:12:40 UTC. Its authenticated runtime check then returned `TEST_ATTESTATION_ACCESS_DENIED`. No test migrations or active application deployment followed.

The existing log maps HTTP 401/403 to that error without retaining the response status or a failure stage. It cannot establish whether the request was rejected before reaching the guard, by challenge validation, by the guard's control-plane read, or by metadata/storage validation. Runner-side control-plane reads and code deployment had already succeeded; this is not evidence that a new credential is required.

The diagnostic correction adds only a fixed failure-stage header to the guard's existing empty 403 responses. The client reports the HTTP status and a whitelisted stage, or `unclassified` for an absent/unrecognized marker. It never logs arbitrary headers, response bodies, identities, tokens or settings. These diagnostics are not authentication evidence and cannot authorize activation. Existing checks and the no-retry behavior are unchanged.

## Worker runtime redirect correction

The guard used `redirect: "error"`, which Node supports but Workers rejects with a `TypeError` before sending any request. The guard's catch converted that exception into its generic 403 response. A real local workerd regression reproduced the failure; Node-only injected-fetch tests had missed the runtime incompatibility. [Cloudflare documents the supported redirect modes and this exception](https://developers.cloudflare.com/workers/runtime-apis/request/#properties).

The correction uses `manual` for the Worker-side control-plane request and retains rejection of every non-2xx response. Redirects remain unfollowed, including their Authorization header. Node-side orchestrator requests retain their supported `error` behavior. No authentication, credential, access policy, binding or deployment compatibility setting changes.

The committed workerd test uses only a loopback fixture API with fake credentials. It proves one valid metadata request returns a receipt, a redirect is never followed, a real fixture denial is not retried, missing authority makes no outbound request, and bootstrap application traffic remains closed. The pinned local workerd supports compatibility date 2026-05-22, used only for this regression; the real deployment date is unchanged. Cloudflare metadata emulation is disabled so the test does not contact hosted providers.

The owner confirmed the bounded diagnostic approval, and that diagnostic was merged. Continue the correction through the existing normal test workflow after green exact-head checks. No access-control change, alternate origin, new credential or alternative deployment is permitted. Unknown or denied attestation still stops before migrations and activation.
