# Creator billing browser acceptance — 8 October 2026

Application source: dd636d0835e43b346727d958f8fc24f77b797598. This increment adds an isolated Chromium acceptance harness and evidence; it changes no production application behavior.

## Result

11 browser checks passed in Chromium 153.0.8010.12. Targeted ESLint passed. The existing 69 lifecycle/security/UI tests and prior production build remain recorded in ../CREATOR-SUBSCRIPTIONS-20261008; the unchanged wider suite was not rerun here.

The real BillingPage server render, CreatorSubscriptionWorkspace React client, billing.css/globals.css, account API, signed Stripe webhook dispatcher, and SQLite migrations were exercised together. The server page's course history also used the actual committed Academy order source. The shared site header, verified customer context, provider transport, HMAC secret and server clock advance were clearly labelled synthetic. All browser requests were intercepted; the synthetic Stripe checkout destination did not contact Stripe.

- USD100/month consent before one checkout creation; existing paid USD25 course order shown.
- Failed invoice recorded as overdue/unpaid, then the same invoice recovered to paid.
- A separate monthly renewal invoice preserved the original paid period.
- Cumulative USD25 then USD100 refunds displayed saved amounts accurately.
- Disputed payment displayed an accounting hold.
- Cancellation acknowledgement lost after provider mutation: pending state and safe retry displayed. Retry confirmed one cancellation operation even while invoice lookup was unavailable.
- Subscription read failure cleared stale financial state; Refresh billing recovered.
- Provider refresh failure preserved saved facts; retry recovered.
- A different verified account subject with the same email saw no invoices/orders, could not start this Creator plan, and received 404 for forged cancellation before provider access.
- Anonymous API received 401; the actual server-page billing failure screen recovered through its Try again link.
- Responsive renders at 1440, 768, 390 and 320 CSS pixels had no horizontal overflow. Bundled Inter and Barlow Condensed fonts loaded. Desktop and narrow/mobile saved renders were visually inspected.

Final isolated database: one subscription, two invoices, eight subscription events, ten paired accounting outbox receipts. All observed account API responses used private, no-store. No browser runtime errors, route errors or unexpected external requests.

## Reproduce on a Linux checkout

Set TMPDIR to a private writable checkout directory. Provide an installed Playwright module and compatible Chromium path through TNGO_PLAYWRIGHT_MODULE and TNGO_CHROMIUM_EXECUTABLE. Run:

    node scripts/acceptance/creator-subscription-billing.mjs

Optional TNGO_EVIDENCE_DIR selects the output directory. Otherwise artifacts stay under .sites-runtime/creator-subscription-browser. The script blocks unexpected browser traffic and stubs provider transport itself; it requires no real credentials.

## Limits

This is application browser acceptance with synthetic verified identity/provider transport, not real Clerk sign-in, Stripe-hosted checkout/payment acceptance, native Odoo invoice posting, or deployed Worker acceptance. No production account, payment, credentials, native Odoo record, logo, shared navigation, central migration journal or db/schema.ts was changed.

The branch intentionally does not own migration 0050–0052 or the central journal/schema integration. The previous isolated full-suite migration-chain failures remain an integration check, not a passing full-suite claim. Root integrates 0053 and its schema appendix.

Native Odoo invoice linkage and reusable Appointment foundations are detailed in ../../../architecture/ODOO-BILLING-APPOINTMENT-GAPS-20261008.md. No implemented Appointment booking workflow was found.
