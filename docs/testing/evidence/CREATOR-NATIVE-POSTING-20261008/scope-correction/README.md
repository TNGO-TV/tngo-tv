# Native invoice scope correction

Independent review of base 2ae26f2 reproduced acceptance after the native sales journal or reversal link was replaced. The corrected double-read requests and validates both fields, exact two-entry ledger structure, configured receivable and income accounts, partner/currency/company identity, USD amounts and balanced company-currency amounts. The native transaction action enforces the same ledger criteria.

Validation: 36 actual service/transport tests pass (12 new scope cases), typecheck with incremental disabled and focused lint pass, and the VPS production build passes. Actual pinned Odoo20 data-module import/action acceptance passes 34 cases; real overlapping transactions and stale-snapshot recovery preserve one native invoice/customer. Eight actual service-to-authenticated-JSON2 journeys pass with the expanded scope reads.

The initial disposable database startup raced PostgreSQL readiness; init.log retains that infrastructure failure. Readiness was checked, init-ready.log succeeded, and all native acceptance ran afterward. No SaaS credentials or live records were used. cleanup.json verifies removal of the exact internal-only disposable containers, volumes and synthetic credentials.

Posted invoices remain not_paid with their full residual. Native payment registration, credit notes and Worker/VPS dispatch composition are separate continuing implementation work. This correction does not claim live installation or deployment.
