# Creator invoice PDF increment — 8 October 2026

This separate increment extends the preserved USD100/month Creator subscription and verified native invoice history. No migration, new pricing, native report generation, invoice creation/posting, message, live read or provider write is included.

## Actual implementation

- Existing committed Creator source and paired native invoice audit/outbox receipts establish exact verified Clerk account, subscription, provider invoice, company 1, website 1, test mode, USD100 economics and native mapping before any document request.
- A dedicated bounded reader verifies the existing native invoice reader's current invoice/line/currency/partner/product/credit scope and exact current source/mapping hashes. Only a posted account.move's invoice_pdf_report_file is read, bound to its exact invoice_pdf_report_id.
- Private ir.attachment metadata must identify that invoice/company, binary PDF content, no external URL/public access, bounded positive size and checksum. Canonical base64, PDF envelope and byte count are checked. SHA-1 matches Odoo's content checksum; it is not a signature or PDF safety claim.
- Native invoice, attachment, full invoice source, server mapping, committed provider source, paired native receipt and verified account context are checked after content retrieval. Missing, draft/canceled, changed, reassigned, malformed or oversized reports return no PDF bytes.
- POST /api/account/invoices/[invoiceId]/document accepts only the opaque provider invoice ID under current account ownership. It rejects queries, bodies, foreign origin, arbitrary native IDs/models and signed-out/cross-account access. Responses use attachment, private no-store, no-referrer, nosniff and sandbox headers.
- Billing retains its approved styling and subscription controls. Native invoices now load within a Clerk account/session-keyed component, clear stale state on failed reads and abort in-flight PDF work on account change/unmount. No external native URL or credential reaches the browser.

## Verified

61 focused Creator document/native invoice checks passed; strict nonincremental type-check, focused lint and VPS production build passed. New browser acceptance: 8 journeys at 390px/1440px, including exact bytes, missing report, recovery and held-response account/session switch. All 11 existing subscription browser journeys pass, including renewals, refunds, disputed payments, cancellation retry and other-account isolation.

Actual components, handlers, service and closed native transport execute against migrated SQLite with synthetic verified sessions/provider/native records. Browser external requests are blocked. Screenshots, results, logs and commands are retained. Native field evidence is reused verbatim from Templates' committed invoice-download evidence, not obtained through a new live call. Saved logs normalize trailing display whitespace; original runtime logs remain under .sites-runtime.

## Integration and remaining distinction

lib/server/creator-invoice-document-backend.ts composes the existing protected getApiKey callback and exact server-owned Creator mappings with the preserved invoice reader and dedicated document transport. It exposes the actual download service and POST handler. No default key loader or runtime activation is installed.

The default Worker route fails closed when that native backend is not connected; ownership and receipt checks precede CREATOR_DOCUMENTS_NOT_CONFIGURED. Existing records remain readable and subscription controls work. Root owns protected runtime wiring and release acceptance. This proves isolated PDF read/download behavior, not a configured native test account download, invoice creation/posting or full Task 10 closure.

Original Task 10 criteria are preserved verbatim in original-task10-criteria.json. USD100 recurring terms, Instructor zero monthly fee, null data tariff and 18% gross policy remain unchanged. No shared navigation/schema/journal was modified.
