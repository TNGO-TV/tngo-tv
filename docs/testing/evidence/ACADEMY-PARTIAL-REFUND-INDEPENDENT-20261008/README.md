# Independent Academy partial-refund review

Frozen candidate: fd663bb510c5455a262a1fca5f16fc31141a7f25. Source was inspected from that commit and the existing integration fixture; no integration or production state was modified. Parent correction began during review, so post-review working hashes are distinguished in target.json.

Confirmed consumer defect: lib/server/odoo-order-projection.ts SOURCE_KEYS/validateSource rejects the authoritative refundedMinor/refundEvidenceSha256 fields. Actual migrated webhook/source plus actual native order projection reproduced SOURCE_INVALID for first projection after partial refund, an already prepared projection after partial refund (stored state stays prepared), and cumulative full refund following partials.

The three passing TAP cases assert the pre-fix failure. This is defect evidence, not technical acceptance. All storage/provider transport was synthetic and isolated. Root is fixing paired optional field validation and explicit holds while preserving historical source hashes. After-correction evidence remains pending.
