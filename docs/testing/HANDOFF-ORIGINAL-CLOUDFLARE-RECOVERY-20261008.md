# Retained original / Cloudflare recovery checkpoint — 8 October 2026

New retained-original delivery requests now place the exact delivery ID, original ID, immutable manifest checksum and original byte count in the existing private Cloudflare copy metadata. An ambiguous response can be reconciled only by finding one exact matching provider record. No missing, duplicate or conflicting match authorizes another copy.

The original is checked again after awaited provider recovery and before CAS acceptance. Concurrent recovery adopts the same UID and never creates another provider job. The existing Brand retry reaches this adapter directly. Academy's saved provisioning reservation now retries that same adapter and atomically links the matching provider result only while its draft/version remains current. Owner recovery for post0050 reservations also requires the independent original. Existing legacy reservations and playback remain available; their custody limitations remain visible.

155 focused/preservation checks pass (128+27), with zero failures or skips. Type-check and canonical lint pass; the79 warnings include preserved review probes, with no warning introduced in these five changed implementation/test files. Command owns the next combined production build/full suite.

## Restore and re-ingest evidence

The test retains8,388,631 bytes, verifies each original part, restores through the actual HMAC-protected source endpoint, removes only the synthetic provider record and creates a separate delivery from the same original. Both provider-input reads equal the full original SHA256. There is one independent original and multipart reservation, and two distinct accepted delivery receipts. The R2/Cloudflare bindings are synthetic; migrated SQLite, application handlers, signing, range serving, byte verification, state changes and selected adapter are actual. This is not a live R2/Cloudflare upload or regional playback measurement.

## Exact remaining Task14/15 work

Original Task14 criterion1 remains incomplete for new live broadcast activation: native retained ingress is implemented and tested, but current event/start/stop control transport and the guarded provider sink still need to be composed with the application. The existing direct RTMPS path remains unchanged until that replacement is proven.

Criterion2 now has exact ambiguous-copy reconciliation and additional Academy conflict/retention checks alongside existing upload, corruption, interruption and tenant tests. Criterion3 preserves existing playback, reports historical custody gaps and adds the selected-adapter restore/re-ingest fixture. Historical provider-only originals may not be recoverable; their recovery is not an invented technical closure gate. No unspecified second-copy requirement is added.

Task15 retains the current four-provider official evaluation, including Mux, and existing approved Cloudflare/R2 selection. This increment improves the selected provider's durable job/receipt recovery. Actual North America and early Asia measurements remain unexecuted; fixture results are not regional acceptance. No additional provider selection, prices, paid resources or new accounts are inferred.

Official copy metadata/private-input contract: https://developers.cloudflare.com/api/resources/stream/subresources/copy/methods/create/
Official exact-name/creator lookup contract: https://developers.cloudflare.com/api/resources/stream/methods/list/

No schema/journal, live credentials, real media, production provider configuration or deployment changed.
