# Fresh copy unpaid merchandise acceptance

The verified activated copy completed the shared application cart, native draft order, delivery rate and private delivery confirmation journey. Native order 27 totals USD55: two USD25 products, USD5 delivery and zero tax. Application and native readback totals and both exact order lines match. There are no native invoices, payment transactions or pickings.

The application used controlled synthetic Clerk ingress and a fresh immutable UUID/account/fixture binding in a dedicated disk SQLite database. Repeated delivery confirmation returned 409 DELIVERY_CHANGED without a second native action. After closing and reopening SQLite, shared HTTP GET retained the quoted order. An unsigned request returned 401 and the other account returned 403. Payment operations remain zero.

All target IDs were freshly discovered or returned by creation in UUID 7b5caf59-f1b2-4360-ad45-d40e02741794, at https://tngo-tv-qa-20261009.odoo.com. Products 2887/2888, carrier 2, pricelist 6, quant 1 and order 27 happen to have numbers also seen on the old copy; they were not reused as identity evidence. New customer 65/shipping 66 and private action 1550 are bound to this copy. Base action 1549, both administrator-only fields and both action source hashes were read back after supported import; no missing dependency was installed.

Cleanup verified native order 27 cancelled, the new product inventory 10 returned to 0 with no reservation, and only the new synthetic products, carrier, pricelist and customer/shipping contacts archived. Nothing was deleted. The saved application SQLite retains the historical quoted receipt; the native draft was subsequently cancelled as cleanup.

Final read-only checks confirm the same UUID, neutralization True, outgoing mail 0, only active jobs 1/5 as in initial preflight, payment_stripe uninstalled and all 26 company-one providers non-live/unpublished. No payment activation, job enablement, access change, external user creation, deployment or DNS change occurred.

Connected receipt and source hashes, setup/import receipts, native totals readback, cleanup and final-state evidence are preserved here. Setup script and ZIP snapshots are in MERCHANDISE-CURRENT-COPY-SOURCE-20261009/setup. Independent SQLite/source backup follows separately. This is actual unpaid native acceptance through shared handlers; paid checkout/invoice/refund/fulfilment and external browser/Clerk acceptance remain open. The original 15-task acceptance matrix is unchanged.
