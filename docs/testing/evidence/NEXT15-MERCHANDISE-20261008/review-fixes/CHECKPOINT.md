# Merchandise review fixes — 2026-10-08

Base: `4e9e45b54d014c1aba6cd75568abce7882e8b1d3`. Source remains isolated on the VPS; no live native order, payment, refund, message, provider activation or deployment occurred.

The review reproduced three defects in the preceding merchandise checkpoint. This correction makes a durably unclaimed `preparing` row claimable on retry using the existing versioned, audited compare-and-swap transition. Only the winning request may create a native order. If acknowledgement of that exact claim is lost, the same request can verify its unique token, version and committed receipt before continuing. Later `outcome_unknown` requests remain lookup-only; no ambiguous operation is recreated.

Native checkout now accepts only a finite, future canonical ISO expiry. Malformed native responses leave the recorded `checkout_pending` uncertainty intact with no checkout URL and cannot start another checkout. A later verified native settlement can still reconcile the order.

Native search uses an ordered 101st sentinel row. Up to 100 complete, uniquely identified records may be reconciled; evidence at or beyond the sentinel is held with `NATIVE_EVIDENCE_INCOMPLETE`. This is an explicit bounded hold, not pagination or a claim that all larger histories are supported. Duplicate native identities are rejected. The transport fixture now applies the actual limit and ordering contract.

Validation:

- `node --test tests/merchandise-*.test.mjs`: 52 passed, 0 failed.
- Existing merchandise browser harness: 4 passed, 0 browser errors; actual components/API/SQLite/adapter with synthetic native transport.
- TypeScript `--noEmit --incremental false`, focused ESLint, `npm run build`, and `git diff --check`: passed.
- Additional Creator/public-watch/Flares/merchandise-policy regression set: 137 passed, 0 failed; evidence is in the separate Creator acceptance checkpoint.

New regressions cover initial INSERT acknowledgement loss, interruption before claim, concurrent retry, claim acknowledgement loss, ignored audit insertion, unknown native outcome without a visible order, malformed/expired/noncanonical expiry, complete 100-refund history, incomplete 101/102/200-refund histories and duplicate native identities. Existing production composition still has no native delivery gateway; external activation gaps in the original checkpoint remain open.
