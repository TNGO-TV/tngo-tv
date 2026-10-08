# Merchandise native provider and shipping review correction
Source parent: 899c33793380add2b8b90b9e6c4f1e62cb356a3b. VPS-only synthetic acceptance, 8 October 2026.

The installed provider model uses active/code and exposes no state field. These fields establish the configured provider identity, not test mode. The adapter now requires independent authenticated Stripe account/balance proof, exact test-mode PaymentIntent identity/amount/customer/reference, and settled Charge/refund evidence. The protected GET-only transport accepts only test keys and closed Stripe object paths; its runtime key loader and native checkout remain unconfigured. No secrets, live orders, live provider reads, charges or configuration changes were used.

Native refund amounts are negative in Odoo 20's official payment_stripe source; exact positive Stripe refunds and credit notes corroborate their amounts. Zero, positive native refunds, fractional minor units, foreign or incomplete refunds, disputes and observed provider/native source drift are rejected. Checkout requires one exact native order and repeats native transaction identity checks after provider proof. Sources: https://raw.githubusercontent.com/odoo/odoo/20.0/addons/payment_stripe/models/payment_transaction.py and https://docs.stripe.com/api/payment_intents/object , https://docs.stripe.com/api/refunds/object , https://docs.stripe.com/api/balance/balance_object .

A concurrent shipping rate cannot adopt a later competing token after a successful batch. The same exact-return check protects parent transitions. Order read/recovery outages clear private state and expose a working Reload order control. Original native acknowledgement recovery and account/session isolation remain covered.

Verification:
- TMPDIR=<checkout>/work/tmp node --test tests/merchandise*.test.mjs: 150 passed, 0 failed.
- node node_modules/typescript/bin/tsc --noEmit --incremental false: exit 0.
- Focused ESLint on six modified/new TypeScript/TSX production files: exit 0.
- npm run build: exit 0; no deployment.
- Existing real component/API/migrated SQLite browser harness: 8 shipping + 7 merchandise/invoice/account journeys passed, no browser errors. Native transport and identity ingress are explicit synthetic fixtures. Mobile screenshot inspected.
- Independent unchanged shipping probes additionally rerun by Media: original race/outage cases and prior journeys pass; separate review receipt is owned by Media.

Limitations: no real Odoo addon installation/PostgreSQL execution or Stripe checkout execution claimed. Cross-provider rereads detect observed changes; they are not an atomic cross-provider snapshot. Temporarily failed reconciliation retains the prior local receipt while the UI reports failure. Delivery re-selection after a previously applied rate remains the next increment.
