# Evidence provenance

schema.json was obtained read-only from the installed Odoo20 /json/2/<model>/fields_get endpoints with fixed company 1/website 1 context, using the existing secure VPS client's protected credential in memory. Redirects were rejected and TLS verified. Only metadata for account.move, account.move.line, res.currency and product.product was requested. No customer/native invoice records or writes were performed.

browser-checks.json and screenshots describe labelled synthetic Odoo/Stripe/account transport against actual application code and migrated local SQLite. creator-regression-checks.json records the existing eleven billing journeys after this UI integration. Compressed logs and verification.json separate implemented/tested state from unperformed live acceptance. SHA256SUMS.json covers every saved evidence file.

The read adapter uses installed tenant metadata; JSON2 reads are separate transactions. Re-reading sources detects observed drift but is not presented as atomic native reservation or posting.
