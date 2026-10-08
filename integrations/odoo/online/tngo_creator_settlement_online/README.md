# Creator test settlement accounting

This data-only Odoo 20 module mirrors verified, already committed test payment and refund outcomes into native accounting. It does not contact a payment provider or move funds. It depends on the exact original Creator invoice posting receipt and current protected accounting configuration.

The system-group-only `settle_test_creator_invoice` action operates on company 1 and website 1. Its closed `tngo_creator_settlement` context contains the current committed Creator invoice source, original posting request hash, exact native invoice ID, protected settlement configuration, and settlement request hash. The configuration names the existing manual inbound/outbound payment methods, bank journal and cash account. USD 100 recurring economics remain unchanged.

The action locks the current invoice and company revision anchor, checks the full original invoice scope, registers and reconciles the exact paid amount through native accounting wizards, and posts linked credit notes plus reconciled refund payments for monotonic refund deltas. It revalidates every prior payment and credit on replay. An unmanaged payment, credit, replacement configuration, dispute, stale source version, altered native scope, or ambiguous receipt is rejected. PostgreSQL rolls back payment, credit and receipt together on failure.

This source is not installed in the live tenant. The isolated pinned Odoo 20 acceptance proves the XML import, restricted safe_eval execution, public accounting methods, rollback, concurrent contention and stale-snapshot recovery. The committed-source Worker authority and protected VPS transport for this new settlement action are a subsequent implementation increment. The native receipt bounds credit notes at 64; the existing application reader currently bounds mappings at 20 and must be reconciled before composing the complete workflow.

See `docs/testing/evidence/CREATOR-NATIVE-SETTLEMENT-20261008/README.md` for exact test provenance and limitations.
