# Paid refund source verification

Source: `43f23ddb19ba18cae6ff472cbdacab935cbe052f`. Transport prerequisite: `273d521738c803627f96a682e15dc3ed95659312` (local cherry-pick `fb48285a`).

The additive read-only reader captures a protected paid quote, current account binding and original processed checkout receipt; validates the exact parent, sole full-value original invoice, reconciled prior credits, complete native refund children and independent complete Stripe charge refund history; repeats observed reads; and returns the exact validated new-intent NativeRefundRequest with bounded secret-free hashes and IDs. Native search uses the fixed transport cap101 but rejects more than19 prior children; Stripe list is exact charge/limit21 and must have has_more=false.

This is new-intent preparation only. Recovery must retain the original request and native child; it must not rebuild prior history after claim. Local owner/mapping/paid-source authority comes from server composition, not this transport reader. Repeated external reads detect observed drift and do not provide a cross-provider transaction.

Validation:40 reader tests plus3 fixed transport boundary tests passed. The reader traverses the actual fixed JSON2 and Stripe GET implementations against synthetic HTTP responses. Types and focused lint passed. Canonical cloud-verify passed identity, types, lint, production build and2955 tests:2932 passed,23 skipped,0 failed. No deployment or production data changes. No live tenant or real Stripe acceptance is claimed.

VPS restore verification: `/home/ammosync/.tngo-odoo/backups/commerce-refund-native-source-20261008T210406Z/CHECKPOINT-RECEIPT.json`, SHA256 `0fb82676e2f7410f0dbc45414e8be491116289ce2f6e020df90c62c4ef6c8f0e`. Git archive and bundle restored and byte-compared for2825 source files; preserved generated Python cache separately. Canonical log gzip is hashed in receipt. Backup covers source/cache, not production data or credentials. The evidence follow-up commit is separate from the backed-up source head.
