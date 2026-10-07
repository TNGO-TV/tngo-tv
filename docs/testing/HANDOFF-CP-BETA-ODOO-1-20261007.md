# CP-BETA-ODOO-1 — consented newsletter preference and Odoo reconciliation

## Bounded checkpoint

This cloud/Odoo lane implemented one complete source-side business flow: a TNGo company-scoped newsletter preference can be subscribed or unsubscribed, produces a durable latest-state outbox event, can be privately read by the authenticated Odoo bridge, and is completed only after Odoo Contact and Mailing Contact IDs are reconciled. No UI, tenant configuration, message send, app install, payment, media action or deployment was performed.

Baseline was clean commit `fe55836f296697db4a294d4d01ffc5bf769c1105`; `.openai/hosting.json` still identifies Site `appgprj_6a8c3d1418188191a3467d4d3b44d2b5`, D1 `DB` and R2 `BUCKET`. The assigned external coordination and ownership files under `/srv/ammosync/...` were unavailable in this cloud container, so this repository handoff is the recoverable lane checkpoint for Central Command.

## Contract changes for integration

- New public service contract: `POST /api/v1/newsletter-preferences`, JSON `{email, subscribed, consentConfirmed}`, with an `Idempotency-Key` of 16–128 safe characters. Subscribe requires affirmative consent; unsubscribe does not. Responses expose a pseudonymous stable external ID, current status/version and replay state.
- New private service contract: `POST /api/internal/odoo/newsletter-preferences`, protected by the existing `TNGO_ODOO_CRM_TOKEN`. Operations are `next`, `read` and `ack`. `ack` requires exact event/version/source digest plus positive Odoo `contactId` and `mailingContactId`.
- New D1 contract: migration `0044_newsletter_preferences.sql`. The row is fixed to `org_tngo`; normalized email is unique inside that company; stable external ID is deterministic; each real preference change increments the version. Every version has an audit and outbox record. Queue selection exports only the current version, preventing stale consent from being pushed after an unsubscribe.
- Receipt contract: `odoo.newsletter.reconciled` stores only event/version/digest and Odoo integer IDs—not the subscriber email. Identical acknowledgement retries succeed; conflicting receipts fail.
- No existing enquiry, Academy, authentication, progress, publication or media contract changed.

## Evidence and limitations

- Focused local integration covers consent validation, normalization, stable IDs, company scope, exact request replay, subscribe-to-unsubscribe supersession, private source reads, source hashing, authenticated acknowledgement, receipt redaction, retry reconciliation and fail-closed bridge configuration.
- The full Odoo application map is in `docs/architecture/odoo-app-coverage-20261007.md`. It distinguishes historical receipts from a currently verified installation list.
- This checkout contains no production secret. The Odoo tenant was not queried; Contacts/Email Marketing installation, model details and transport activation remain unverified. No signup or email was accepted by a human or provider.

## Precise next checkpoint

CP-BETA-ODOO-2 should run the documented read-only installed-app/model inventory from the authorized VPS, then execute one non-sending tenant reconciliation against a deliberately created test address: create/reuse the Contact via stable external ID, create/reuse its Mailing Contact/list state, acknowledge only after both commits, repeat the same event to prove idempotency, change to unsubscribe, and prove stale subscribe cannot be replayed. Capture redacted IDs/digests and clean up or retain the record according to the agreed test-data policy. If tenant access is not available, the next independent source increment is a draft-only Sales quotation adapter with the same company/idempotency/reconciliation properties.
