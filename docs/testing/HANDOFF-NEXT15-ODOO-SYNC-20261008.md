# Next15 Task 8 — Odoo delivery reliability checkpoint

Date: 8 October 2026. Source workspace: /srv/ammosync/workspaces/tngo-next15-media-20261008.

This is a tested application/bridge source checkpoint. No live Odoo call, credential creation, live journal change, scheduler activation, customer message, financial action or deployment was performed.

## Implemented on the existing foundation

The application retains its committed enquiries, version checks, routing/consent proofs, tenant isolation, outbox and atomic delivery acknowledgements. The runner reuses integrations/odoo-candidate, including its verified symbolic routing, existing CRM exporter, version-two journal reader, pre-create checkpoints and remote lead reconciliation. It does not copy, replace or reset that foundation.

The owner Odoo page now shows a redacted delivery error, attempt count and retry time when a pending delivery has a failure receipt. The dedicated authenticated enquiry endpoint accepts an exact report-failure operation and writes the receipt with the existing outbox attempt/backoff change atomically. Duplicate reports replay; changed attempts conflict. Failure metadata contains no contact details, enquiry body, provider response or token.

Transient failures defer the same outbox event for 30 seconds, doubling to a maximum of 15 minutes. A later bounded pass uses the same enquiry reference and existing CRM journal. Remote creation and application acknowledgement are separate phases. If the remote write succeeded before a transport failure, the preserved exporter discovers and verifies that lead. If application acknowledgement committed before its response was lost, the reporter verifies the durable application receipt and returns acknowledgement reconciled. Neither path authorizes replacement lead creation.

Conflicts, mismatched leads and uncertain creation remain explicit reconciliation states. The existing candidate reconcile-enquiries command remains the mechanism for already owner-authorized historical reconciliation. The new runner does not invent a new remote update workflow, clear checkpoints or automatically repair conflicting leads.

## Execution contract

scripts/odoo-enquiry-runner.mjs exports a tested runner, dedicated bounded failure reporter and CLI. Its foundation directory is explicit and absolute; required modules resolve within that directory. Current tests default to the tracked candidate relative to their own file, so changing the shell working directory cannot silently skip the roundtrip.

The CLI requires run, --foundation-dir, --origin and --routing-config. Optional --token-dir and --crm-dir retain the existing protected readers and journal. The routing receipt is parsed before credentials are read. Origins remain the existing exact TNGo allowlist. There is no key-value argument, generic RPC, new account or new secret store.

Example shape after the matching application endpoint and candidate release:
node scripts/odoo-enquiry-runner.mjs run --foundation-dir /absolute/application/integrations/odoo-candidate --origin https://tngo.tv --routing-config /absolute/private/verified-routes.json

That example was not executed. Preserve the existing live CRM journal; a fresh journal is not an upgrade/recovery shortcut. One invocation performs one existing bounded pass; no daemon, cron or retry loop was installed. Retry timing is durable in the application outbox and becomes eligible for a later pass.

## Verification

Final application typecheck and lint passed. All Odoo/enquiry regression files: 337 tests, 336 passed, zero failed, one skipped. The skip is the test that rejects unsupported non-Linux platforms while the test host is Linux.

Real Linux storage, private file permissions, symlink/hardlink refusal, writer locking, durable journal replay and token-file tests ran using a fresh non-live root under /home/ammosync. Existing source directory permissions were not weakened and live credential/journal paths were not used. The opt-in environment names are TNGO_PRIVATE_FS_TEST_ROOT, TNGO_CRM_TEST_ROOT and TNGO_BRIDGE_TOKEN_TEST_ROOT.

The ten new roundtrip/transport tests use the current actual app handlers, migrated SQLite, a durable local SQLite journal, preserved real bridge/exporter/fixed Odoo client and fake Odoo responses. They cover:
- Creator, teaching, advertising and brand routes using verified company/team/stage ownership, with independent stable references.
- Remote durable creation followed by transport loss; retry discovers the original lead once.
- Acknowledgement failure after successful creation and lost response after committed acknowledgement.
- Exact failure replay, changed attempt conflict, foreign tenant/company refusal and static redaction.
- Redirect/body/deadline bounds and rejection of arbitrary bridge operation injection.
- The same ten tests pass from outside the repository working directory, without a foundation override.

The pre-existing candidate suites additionally cover explicit historical reconciliation and version-two private filesystem journals. These are synthetic/local tests, not evidence of a completed live Odoo learner journey, live CRM sync activation or deployment.

No SQL migration, package version, commerce, accounting or booking change was needed. Central Command owns combined application verification, private testing deployment and later runtime activation. Media infrastructure gaps remain exactly as recorded in the separate media handoff: regional provider execution is not claimed.
