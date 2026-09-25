# TNGo catalogue and CRM bridge — 25 September 2026

This candidate extends the existing application with `/studio/odoo`, explicit
TNGo advertising intake at `/advertise`, and private machine endpoints for the
VPS catalogue/CRM bridge. It has not been released or activated.

The owner dashboard shows catalogue freshness, explicit mapping issues, native
published Academy courses, eligible pending enquiries and held jobs. Restricted
or stale Odoo details are withheld. Existing Academy publication, entitlement,
progress and playback remain authoritative; public Academy readers are unchanged.

Advertising submissions require explicit TNGo routing and consent. The enquiry,
linked evidence/audits and metadata-only outbox job commit atomically. Same-key
retries return the existing receipt. Existing manufacturer enquiries are not
backfilled or automatically exported. The page uses the existing age gate.

The machine endpoints use separate tokens and fixed TNGo scope. Catalogue writes
use strict metadata validation, a 4 MiB limit, R2 conditional writes and exact
sequence replay. CRM delivery reads fresh source/audit/consent, then acknowledges
the exact version/digest/lead receipt transactionally. Queue selection excludes
known ineligible jobs and duplicates before the limit; held jobs are not marked
delivered. The existing VPS exporter retains durable creation checkpoints and
reconciliation for uncertain outcomes.

## Shared surfaces for Central integration

- Additive migration `drizzle/0036_tngo_enquiry_routing.sql`, `db/schema.ts` and
  `drizzle/meta/_journal.json`. Reconcile the migration number if Central advances.
- `cloudflare-env.d.ts`: optional `TNGO_ODOO_CATALOG_TOKEN`,
  `TNGO_ODOO_CRM_TOKEN`, `TNGO_ODOO_CRM_INTAKE_ENABLED`.
- Studio navigation and the advertising link on the manufacturers page.
- New routes/helpers/tests and extended synthetic workflow preview.

Site identity, existing DB/BUCKET bindings, package lock and owner checkouts were
preserved. Branch: `codex/odoo-workflow-integration-20260925`, based on Central
`62671374f05bc57900dcdb216d401c9c3dcd46af`.

## Validation

`node scripts/cloud-verify.mjs` passed identity, TypeScript, lint, production build
and **542 tests** on the VPS. Existing non-failing warnings remain. The full Odoo
JavaScript suite passed **204 tests**, with two expected platform skips, using
`TNGO_TEST_APP_DIR=/srv/ammosync/workspaces/tngo-odoo-app`. Actual app handlers,
SQLite, R2 contract and bridge/exporter clients ran against synthetic transports.

Browser checks used actual components with disclosed synthetic owner/API fixtures:
unavailable intake, failed-submit retention, retry receipt/reset, desktop and
390px form/dashboard, fresh/restricted/stale/missing/error catalogue and held/error
queue states. No live records were saved. Preview and SSH tunnel were stopped.

## Release configuration

The VPS package is at
`/srv/ammosync/workspaces/tngo-odoo-integration/integrations/odoo/bridge-service`.
Its README contains manual commands and recovery rules. No scheduler is installed.
Review/apply migration 0036 in the existing release workflow, retain private R2
storage, provision independent 64-character lowercase hex tokens using protected
secret entry, and select a serving origin that does not redirect. Token files on
the VPS are intended at `~/.tngo-odoo/bridge/catalog-token` and `enquiries-token`;
they are separate from the existing protected Odoo key. No new tokens were created
or read during this build. Intake defaults off and requires its flag to equal
`true` plus valid schema/platform-channel configuration.

Approve actual course mappings, review Odoo service permissions/automations and
perform controlled acceptance before enabling production intake/delivery. Preserve
the existing CRM journal across all workers. No provider changes or video capacity
were activated. Continue from the existing video infrastructure build queue.
