# Task 12 merchandise checkpoint — 8 October 2026

Continuation branch: codex/tngo-next15-merchandise-20261008.
Existing checkout: /srv/ammosync/workspaces/tngo-next15-templates-20261008.
Baseline: e9b93b3eb6ceee252bfee702f030ccf9a73c4b43.
Old template branch and d1362d6 checkpoint remain preserved.

Implemented

- Reviewed Creator/Instructor storefronts and books reuse the existing Odoo-owned mapped product catalog. Public DTOs omit source revisions, product/partner identifiers, actors and private metadata.
- Persistent exact Clerk-account cart with version checks, bounded quantities, server-derived account-scope token and current catalog prices. Stale account tabs cannot write another account's cart. The existing Clerk user/session boundary remounts merchandise workspaces and clears previous account state; a stale preparation response cannot redirect the new account.
- Idempotent native order preparation pins a current cart and reviewed mapping. One order per account/cart version; lost native-create responses become lookup-only retries. Native currency, stock, publication, source revision, lines and totals are rechecked.
- Explicit order review precedes test checkout. The gateway verifies a mapped native test provider before creating checkout, then validates the exact transaction, amount, currency, partner, order and allowed checkout origin.
- Private order/history APIs and UI project native invoice, payment, refund and fulfilment evidence. 18% is calculated from full approved gross through the existing commerce policy, without pre-deducting provider fees.
- Atomic order-event receipts accompany state changes; suppressed event insertion rolls back the state. Stored payment/refund projection must still match its committed receipt.
- Current application composition has no live/native merchandise transport: cart works from trusted catalog, checkout displays "not connected" and never claims a native reservation, payment or delivery.

Evidence

- 45 focused tests passed, 0 failed/skipped: merchandise-commerce, merchandise-catalog-http, merchandise-session-ui and existing Odoo business-catalog.
- Four actual Chromium component/API journeys passed: saved cart with inactive checkout, synthetic native order → explicit test checkout → verified payment/refund, desktop/mobile layout, and switched-account rejection.
- Browser errors: none. Mobile screenshot was visually inspected; approved inherited dark/lime palette and no horizontal overflow.
- TypeScript --noEmit --incremental false: passed.
- Focused ESLint: passed with no warnings/errors.
- npm run build: passed.
- Read-only native fields_get audits: existing protected VPS key helper, company 1/website 1. No key was printed/copied. Evidence includes only field metadata.
- Full combined verifier and Drizzle/schema/journal parity are root's integration step, after 0056/0057 registration; this lane did not alter shared schema/journal or run a knowingly incomplete combined migration registry.

Commands

    node --test tests/merchandise-commerce.test.mjs tests/merchandise-catalog-http.test.mjs tests/merchandise-session-ui.test.mjs tests/odoo-business-catalog.test.mjs
    node node_modules/typescript/bin/tsc --noEmit --incremental false
    node node_modules/eslint/bin/eslint.js lib/domain/merchandise.ts lib/server/merchandise-*.ts lib/server/odoo-merchandise-native.ts app/shop app/api/account/merchandise tests/merchandise-*.test.mjs tests/support/merchandise-fixture.mjs scripts/acceptance/merchandise-browser.mjs
    npm run build

Browser command uses VPS-local Playwright/Chromium locations recorded in browser-command.txt. All provider traffic in that harness is blocked; catalog, identity ingress and native RPC are explicit synthetic fixtures. Actual UI, API handlers, domain services and migrated SQLite run.

Remaining native-integration work (Task 12 is not declared fully live-complete)

- Configure an approved protected native bridge and exact account/partner/pricelist/address mappings. No live customer or product was created or modified.
- The actual exposed payment.provider schema omits state. Test-mode proof cannot be assumed. Native provider configuration/access must supply verifiable test mode before activation.
- Native shipping/carrier selection and real native website checkout-session creation must be configured. Physical orders require an actual native delivery line, even if its confirmed fee is zero; digital books require no physical delivery. The adapter does not guess tax, shipping, FX, stock or a checkout URL.
- Invoice/refund/payment/fulfilment reconciliation is implemented and tested. Invoice PDF delivery, customer-initiated refund execution and native shipment dispatch are not enabled or represented as completed customer actions.
- Native refund evidence must match its original payment and posted credit note. Ambiguous outcomes do not auto-create a new transaction.
- Add root-owned public/profile/account navigation hooks, register migration 0057 and its supplied Drizzle appendix, then run combined validation.
- No production deployment, live migration, native order, charge, invoice, outbound message, refund or shipment was performed.

Next authorized lane item: update the existing Creator release browser fixture to include exact retained-original receipts and cover retained acceptance, provider-only rejection, custody/rights changes and withdrawal/player/captions revocation.

Committed text log copies trim trailing whitespace only; original command logs remain in ignored work/.
