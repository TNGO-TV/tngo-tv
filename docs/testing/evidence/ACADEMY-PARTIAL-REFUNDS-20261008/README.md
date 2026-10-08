# Academy partial-refund implementation — 8 October 2026

The actual Academy Stripe test webhook now persists each successful partial refund as an atomic payment-event/audit pair. It advances the order version without revoking paid access until verified cumulative refunds equal the original gross. Accounting calculates the 18% platform share from the remaining gross, preserving prior immutable receipts and historical source hashes. Customer billing shows the verified refunded amount.

Independent refund identities cannot be counted twice. Concurrent different refunds retry against the new order version. Paired audit evidence, exact source hashes and in-transaction compare-and-swap guards reject missing or changed proof. Full refunds preserve an existing owner/dispute revocation rather than restoring access or rewriting its actor/version.

## Verification

- 15 focused Academy integration tests pass, including concurrency, lost acknowledgements, rollback, corrupt recovery evidence, account isolation and historical full-refund compatibility.
- The attached focused43 log also includes six booking route authorization/body checks and22 booking bridge/service tests using the actual HTTP route.
- Six actual billing server-component browser checks pass at390/1440px for partial, full and other-account states. The390px partial screenshot was visually inspected; no overflow. Browser uses migrated isolated SQLite and synthetic authenticated account/provider responses; unrelated header/subscription/invoice components are omitted. No external browser traffic.
- Canonical combined verification and independent review remain separate integration steps. This checkpoint alone does not close Task9 or claim deployment.

No migration, production write, provider activation or live payment was performed.
