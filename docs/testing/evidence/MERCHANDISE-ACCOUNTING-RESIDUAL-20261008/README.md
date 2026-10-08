# Merchandise refund accounting balance validation

8 October 2026. Commerce source is based on integrated tree 289e5043, preserved in merge e8b6c279.

The previous settlement reader matched posted native credit totals with independently verified Stripe-test refunds, but did not read invoice/credit residual balances or require credits to be paid. Consequently an unreconciled credit, inconsistent paid invoice balance, or a balance changed during provider proof could be committed as verified accounting.

The fix adds account.move.amount_residual to the closed native read allowlist and settlement snapshot. It validates nonnegative bounded invoice residuals, requires paid/reversed invoices to have zero residual, and requires posted credits to be paid with zero residual. The existing second native read now detects balance changes during provider verification. Checkout, provider execution, delivery actions and order locks are unchanged.

Eight new accounting cases exercise the actual merchandise service and gateway with synthetic native/provider records and real local SQLite transitions. Before the fix seven fault cases failed because no rejection occurred; the valid partial-refund case passed. After the fix the affected merchandise suite passes 241 tests with no failures or skips. A first broader run exposed one old 100-refund fixture lacking residual data; it was updated and its failed log retained. This is fixture-based acceptance, not new live or native-runtime refund execution evidence.

The original eight isolated-chain subscription failures remain preserved in CREATOR-NATIVE-SUBSCRIPTION-CONTRACT-20261008. The current source includes Command's integrated migration chain; its canonical result is recorded separately. No production deployment, native tenant mutation, charge, access change or backup deletion occurred.

## Final verification

Canonical `node scripts/cloud-verify.mjs` passed: type-check, lint, production build and 2,657 tests (2,634 passed, 23 skipped, zero failures). Logs are preserved as gzip copies; original raw failed and successful logs remain on the VPS. This pass belongs to this merged Commerce source, not the earlier isolated subscription snapshot.
