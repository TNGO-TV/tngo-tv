# Native accounting, PDF and physical fulfilment — 8 October 2026

This increment isolates invoice compatibility and native acceptance from the completion-dispute integration fix.

## Implemented corrections

- Odoo20 fields.Binary.convert_to_read returns an envelope with content (base64), size and optional filename. The existing merchandise gateway expects canonical base64. The fixed JSON-2 adapter now normalizes only account.move.invoice_pdf_report_file after validating exact envelope keys, bounded content, base64 form, declared byte size and safe bounded filename metadata. Existing invoice ownership, company, attachment, PDF/checksum and before/after checks remain in the gateway. Legacy string/false representations remain compatible.
- Native physical merchandise requires sale_stock; Delivery plus website_sale did not install stock.warehouse/stock.picking in the synthetic Odoo20 database. sale_stock is now an explicit checkout data-module dependency. This is a source prerequisite, not actual tenant installation.

## Actual native acceptance

Pinned Odoo20 Community and PostgreSQL16, synthetic data only. Native Stripe provider API was replaced in memory with the declared synthetic ledger; confirmation email was stubbed and invoice generation used manual sending. No real provider call, production configuration change or public browser acceptance occurred.

Transaction-scoped native accounting: sale.order confirmed; one customer USD invoice posted; account.payment created and linked to the exact transaction/invoice; invoice payment_state paid, residual zero and payment state reconciled. Repeated _post_process_with_lock produced no duplicates. Default synthetic sale_automatic_invoice was false; it was explicitly enabled only in the disposable test transaction. Actual tenant auto-invoice/journal/cron readiness remains to be checked, not assumed.

Physical journey after installed sale_stock: native fixed-carrier delivery, exact checkout preparation, durable provider claim, processing, verified native event recording, exact scoped native processing/accounting, private native invoice PDF, picking validation and stock reduction from 10 to 8 for quantity 2. Repeated native post-processing preserved the same invoice/payment/picking IDs. Native PDF field was read using its actual BinaryValue.content and its read-envelope independently compared to the same bytes. Final PDF: 38007 bytes, SHA256 0cda85d582ee5a473d67bd9b8c7f0592322ae10ed5a64a0e606bbdb81e4a30ed.

Final report generation reused the initial preserved synthetic filestore and a report asset server bound only to 127.0.0.1 inside a Docker network-none namespace. The acceptance container shared that namespace; no host port was published and no external provider network was available. Final physical-fourth.log has no earlier missing-filestore or wkhtmltopdf connection warnings. Report server is stopped and its volume retained. PDF structure/private ownership/size/content were checked; no brand/layout visual approval or browser acceptance is claimed.

Preserved earlier evidence: physical-first.log exposed the missing stock dependency; physical-second/third logs show the BinaryValue fixture correction and isolated report asset failures, respectively. No failed data/logs were removed. Invoice/JSON-2 tests: 70 passed, zero failed/skipped. Scoped lint passed. Typecheck only reports inherited missing creator-posting-bridge; no new errors or whole-lane build claim.

## Still required

Real test-provider/native-tenant readiness and customer browser journey; actual existing company auto-invoice, provider journal/payment line and native processing cron readiness; actual stock/configuration/fulfilment operations. The native fixture is not proof that live configuration is ready. It does not change overall Task12 acceptance or deploy any work.
