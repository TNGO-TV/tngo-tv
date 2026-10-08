# Advertising review: f0f9c09

Two concrete defects remain; the existing 25 focused tests pass.

1. **P1 — Revoked owner can publish an in-flight change.** The actual owner guard passes before membership is revoked, but POST/PATCH mutation SQL never checks current membership again. The migrated fixture revokes it immediately before the transaction: POST201/PATCH200 both persist active content. Add transaction-owned authority predicates and preserve CAS/audit/outbox behavior.
2. **P2 — Pending save silently discards newly selected artwork.** The actual 390px form lets a user select a file while a PATCH reply is held. The older reply clears file state, while the native input retains its filename and no asset was saved. Disable mutable controls during save/upload or retain newer draft revisions; test a delayed response.

Reproduction files and compressed logs are adjacent. All database and identity records are synthetic. Root source was read only. Exact candidate hashes, passing checks and limitations are in review.json.

The next Task13 increment is a trusted sponsor-account/native Odoo order/invoice observation tied to the exact reviewed message version/hash, with native paid/refund/dispute evidence and deterministic18% allocation. Existing course receipt, native invoice and merchandise payment readers supply reusable patterns. The inactive marketing.campaign preparation is not campaign billing. Do not invent prices or activate payments/dispatch to make the test pass.
