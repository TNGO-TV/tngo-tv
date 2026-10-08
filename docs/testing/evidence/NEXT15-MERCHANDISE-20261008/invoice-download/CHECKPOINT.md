# Merchandise native invoice downloads — 2026-10-08

Parent-authorized continuation of original Task 12, based on `dee292685ad1335614cf354cff3c19aab90d3a22`. This increment adds customer invoice/credit-note downloads to the existing shop; no replacement catalog, ledger, schema or shared navigation is introduced.

The native read-only field audit confirms `account.move.invoice_pdf_report_id` and `invoice_pdf_report_file`, together with attachment company, record linkage, MIME, size, checksum and revision metadata. The exposed attachment schema omits the legacy `datas` field, so the adapter reads the invoice's dedicated PDF field. The protected VPS key was used in memory through the existing secure-store client for field metadata only; no key was printed/copied and no live invoice/customer document was fetched.

Implementation:

- The existing receipt-verified order projects opaque ordinal document keys; native invoice/attachment/customer IDs and source URLs remain private.
- POST-only invoice download requires the current signed-in account, same-origin JSON request, matching account scope and exact order version. The server selects only an invoice or credit note in that order's committed verified settlement. An arbitrary native model, ID or URL is never accepted.
- The gateway revalidates current native payment/invoice/refund/order/company/partner evidence. It reads the dedicated invoice attachment, checks exact linkage, private binary/PDF metadata, an 8 MiB limit, canonical base64, PDF signature/end marker, byte size and native SHA-1 consistency. It repeats invoice/attachment/settlement reads and checks the local order version before returning bytes.
- The response is a private, noncached, forced PDF attachment with `nosniff`, a sandbox CSP, no-referrer and a generated safe filename. No PDF is persisted in the application database.
- The existing account/session boundary and a new keyed order boundary clear the client state; leaving/changing the account aborts a pending download before a browser file can be started. Missing or changed native PDFs produce a visible error, without generating invoices or claiming success.
- Shop-only button spacing follows the existing palette and provides separate controls at mobile sizes.

Validation:

- All merchandise tests: **83 passed, 0 failed**, including 31 additional invoice cases/subtests.
- Actual Chromium component/API journeys: **7 passed, 0 page errors**. Exact invoice and credit-note byte downloads, missing-PDF rejection, switched-account rejection and delayed PDF cancellation run through the actual services/handlers and migrated SQLite. Native data and Clerk hook/identity ingress are explicit synthetic fixtures; this is not live Clerk/Odoo acceptance.
- TypeScript, focused ESLint, Git whitespace checks and application build passed. Final mobile pixels inspected; no horizontal overflow, with clear separate download buttons.
- Native access remained read-only field metadata. No live order, charge, invoice, refund, message, shipment, provider activation or deployment was performed.

Limits retained:

The production composition still has no approved native transport/customer mapping installed. The download controls are disabled when that gateway is unavailable. This code retrieves an existing stored PDF; it does not render/send an invoice or fall back to a chatter attachment/public URL. PDF checks verify format boundaries and native consistency, not semantic safety or a digital signature. Repeated reads detect observed changes but are not a cross-request native database transaction. Actual configured-bridge roundtrips and owner-authorized real test documents remain deployment acceptance work.

Original Task 12 still includes protected bridge/account/partner/pricelist/address configuration, shipping/carrier checkout integration and refund/fulfilment execution. This checkpoint does not declare the whole task live-complete.

Primary contract references:

- [Odoo account.move dedicated PDF attachment field](https://github.com/odoo/odoo/blob/19.0/addons/account/models/account_move.py)
- [Odoo binary field base64 contract](https://github.com/odoo/odoo/blob/19.0/odoo/orm/fields_binary.py)
- [Odoo native attachment checksum and metadata](https://github.com/odoo/odoo/blob/19.0/odoo/addons/base/models/ir_attachment.py)

Initial validation caught a DOM append typing mismatch, an effect-state lint finding and one fixture trailing space. They were fixed using `appendChild`, a keyed order reset and whitespace correction; successful checks were then rerun. Raw logs remain in the ignored `work/` directory.
