# Commerce and Odoo foundation checkpoint — 2026-10-08

Branch: codex/tngo-next15-commerce-odoo-20261008. Baseline: 40c7e76.
Workspace: /srv/ammosync/workspaces/tngo-next15-commerce-odoo-20261008.
This is a code checkpoint, not completion of all next15 tasks or a deployment receipt.

## Implemented behavior

- The versioned commercial policy applies 18% of gross before costs in integer USD minor units across course, booking, merchandise, publication, advertising, creator-subscription and other revenue categories. Half-up rounding is performed on remaining gross; cumulative refund reversals preserve exact conservation regardless of refund partition. This provides a common rule, not invented source transactions.
- Creator terms specify USD100 monthly. Instructor terms specify no monthly fee, with per-booking data charges explicitly unconfigured. Other account subscription prices remain unconfigured. Creator and instructor merchandise is enabled in the capability contract. No collection is activated.
- The owner-only /studio/commerce screen and /api/studio/commerce API show committed Stripe-test course order evidence. Saving reconciliation creates a matched local audit/outbox receipt atomically. Both writes recheck current owner membership, source version, payment proof and refund/dispute evidence. A skipped write, revoked role or changed order aborts the batch. Deterministic receipt IDs reconcile retries and uncertain acknowledgements without duplication.
- Paid receipts retain an unreleased allocation; full refunds reconcile to zero; disputes remain held. Each lifecycle version appends a new receipt, preserving prior evidence. The inactive accounting topic has no sending consumer. Odoo still owns invoices, tax configuration and journal posting; no payout is released.
- /account/billing and /api/account/billing return only the exact verified customer subject's Stripe-test orders. There is no email fallback or request-selected customer/company. Provider IDs, provider secrets, checkout URLs and native source hashes are excluded. Terminal payment status requires the existing committed payment proof. Invoice and subscription status remain explicitly unconnected/inactive.
- The existing private Odoo business catalog now supports explicit creator_merchandise and instructor_merchandise products with required channel IDs. Classification and channel ownership must come from the trusted exporter; no product-name guesses. The selector runs before joining mappings, including unavailable products, so another channel's titles, keys and counts do not leak. Existing book readers continue returning only books.
- The dedicated server-token POST /api/internal/odoo/business-catalog reuses the existing bounded JSON, strict scope, monotonic revisions and conditional R2 write contract. Browser origins, arbitrary fields, foreign company/site, unknown classifications and floating prices are rejected. No new token was created or configured.
- GET /api/brand-studio/channels/[slug]/merchandise uses the existing current verified channel membership guard, never a caller-selected channel ID. Stale, unpublished, unavailable or unmapped records remain withheld. Checkout is not activated.

## Existing Odoo foundation and current evidence

Root independently completed the live, read-only Odoo audit using the existing secure VPS client. The evidence is committed in 741e654 at docs/testing/evidence/NEXT15-20261008/odoo-app-inventory.json, SHA-256 9d712640d7be8acd5567d2d8f9b7285bb69b523993557c6a843a9ff6266d5715.

Odoo20.0 has 80 application modules, 36 installed. Installed apps include accounting, appointments, approvals, contacts, CRM, documents, helpdesk, knowledge, marketing automation, email marketing, project, purchase, sales, subscriptions, sign, social, inventory, ecommerce, eLearning and Studio/automation. This supersedes earlier notes saying installed status was unknown. It does not demonstrate any new synchronization or accounting posting.

TNGo Media is company1, website1 belongs to company1, country South Africa, company currency ZAR. The prior US/USD instruction was for Shot Bonus. This lane preserves TNGo fiscal settings. USD is the existing checkout/catalog contract and approved Creator fee currency; no exchange rate or currency conversion is invented.

| Business responsibility | Approved existing Odoo apps | TNGo boundary and current status |
| --- | --- | --- |
| Customer identity and relationships | Contacts, CRM, Helpdesk | Clerk remains the verified login subject; explicit tenant-owned mappings and existing enquiry delivery contracts remain authoritative. |
| Creator subscriptions | Subscriptions, Sales, Accounting | USD100 monthly terms are implemented; native Odoo product, tax and recurring collection configuration is not activated. |
| Instructor bookings and data | Appointments, Sales, Accounting | No monthly fee; per-booking data rate stays unset. No guessed booking price or automatic charge. |
| Creator/instructor merchandise | Ecommerce, Sales, Inventory, Purchase, Accounting | Strict product/channel catalog projection and scoped read API exist; inventory, fulfillment and invoices remain Odoo-owned. Checkout is pending explicit product/order integration. |
| Revenue reconciliation | Accounting, Sales | Exact 18% gross allocations and idempotent native order evidence preparations exist. External posting, mappings and reconciliation transport remain pending. |
| Customer billing | Accounting, Subscriptions | Real native test-order history is available. Odoo invoice and subscription views need exact account-to-partner mapping before exposure. |
| Learning and business workflows | eLearning, Documents, Sign, Approvals, Project | Existing course ownership, rights, publication and learner entitlements remain preserved. This lane adds no substitute LMS. |
| Newsletter, social and automation | Email Marketing, Marketing Automation, Social, Studio/Automation | Existing consent and scoped delivery boundaries remain. This checkpoint sends no campaign or email. |

## Verification

- Fresh npm run install:ci succeeded in this VPS workspace.
- Focused commerce and existing Odoo business/catalog suites: 40 passed, zero failures.
- Repository-required cloud-verify.mjs: exit0; type-check, lint and production build passed; 1,247 tests, 1,237 passed, 10 skipped, zero failures.
- Verification used TMPDIR=$PWD/.sites-runtime/tmp with directory mode700. No shared temporary files or backups were removed.
- Exact file hashes, full verification log hash and limitations are recorded in verification.json. The complete verifier output is preserved byte-for-byte in cloud-verify.log.gz (gzip).
- No database schema/migration was added. No production data, Odoo tenant record, payment activation, secret or provider configuration changed.

## Integration and remaining work

Root owns integration and the /studio/commerce navigation link. The template lane owns /account/billing account navigation and safe return-to allowance. Neither shared navigation file was edited here. Root must verify the combined migration chain with the media/template branches and perform browser acceptance after integration.

The present course adapter covers committed paid/refunded/disputed Stripe-test order evidence. All categories share the tested allocation rule, but bookings, merchandise, advertising, publications and subscriptions still need their authoritative order adapters. Partial-refund math is covered exhaustively; the current native payment ingestion supports full-refund proof and must not be advertised as partial-refund processing.

Actual Odoo product/partner mappings, currency/tax treatment, invoice synchronization and recurring collection remain future integration work. Instructor data rates are intentionally unset. No live payments, fake invoices, fake inventory, fulfillment, payouts or completed subscription lifecycle are claimed. The new catalog endpoint is ready for the existing private exporter contract; no live catalog sync was performed in this lane.
