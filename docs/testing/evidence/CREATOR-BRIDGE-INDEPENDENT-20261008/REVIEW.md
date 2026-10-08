# Independent Creator posting bridge review

Target f5fd1223ebe29fa20c31b9e6b0f92ebc4d92f4b5, preserved immutable source snapshot. All 16 supplied hashes match.

The 66 existing tests pass independently, including the four protected-storage cases rerun with the producer's existing safe non-live fixture root. Native Odoo20/JSON2 evidence is producer evidence inspected, not independently executed in this review.

Two additional actual-fixture probes pass: native account rebinding after a lost acknowledgement is rejected; three concurrent identical recovery confirmations create exactly one audit/outbox pair and one native invoice.

One additional probe fails: current native company configuration can be disabled during the final native invoice observation, after the bridge's final descriptor verification. The bridge still reports posted, sends one Worker confirmation and creates its mapping. The invoice's financial scope is unchanged; the failure is loss of the current descriptor authority during the awaited observation.

The exact probe and before output are preserved here. The expected result is CREATOR_POSTING_DESCRIPTOR_CHANGED with no Worker mapping confirmation, retaining one native invoice for later safe reconciliation. The implementation owner has the reproduction and owns correction. No source implementation, live native data, credentials or deployment changed in this independent review.

## Corrected independent after verification

Correction e5a412e16c0a92d1a2d12bc5257a5804f0e01c18 was separately archived so newer producer work did not affect this run. Both correction source hashes match. All three original probes run unchanged and pass. Native configuration loss during the final invoice observation now returns CREATOR_POSTING_DESCRIPTOR_CHANGED, sends zero Worker confirmations and leaves the mapping absent while retaining exactly one native invoice.

All 68 corrected producer tests independently pass, with all real protected-file cases enabled. An additional independent authority-restoration probe passes: restoring the exact descriptor reconciles the retained native invoice and writes one confirmation without another native creation. This run totals69pass/0fail/0skip, plus the separate unchanged3pass.

The reproduced finding is closed for the tested frozen correction. This is bounded cross-system observation, not a claim of distributed atomicity. The actual Odoo20/JSON2 runs remain inspected producer evidence, not a new independent native execution. No live actions or implementation edits occurred in this review.
