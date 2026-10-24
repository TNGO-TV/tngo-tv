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
