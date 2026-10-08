# Next15 media checkpoint - 8 October 2026

Branch: codex/tngo-next15-media-20261008; baseline: 40c7e76.
Workspace: /srv/ammosync/workspaces/tngo-next15-media-20261008.
This checkpoint is source and local synthetic test evidence. Nothing was deployed, no real media was uploaded, and no alternate provider, credentials, account or purchase was created.

## Implemented

New Brand/Creator and Academy browser uploads retain their original bytes in the existing private, owner-controlled R2 bucket before any new Stream processing job. The server re-reads every bounded part, computes SHA-256 per part and an ordered part-manifest SHA-256, and writes an immutable receipt bound to exact object key, ETag identity, bytes, uploader, organisation and destination. ETag is object identity, never claimed as a cryptographic checksum. The checksum algorithm is explicitly sha256_part_manifest_v1, not a full-file SHA-256 claim.

New delivery jobs require the matching receipt and current stored-object identity. Stream fetches the retained original through a short-lived, signed, bounded-range source route. Resumable browser parts, bounded verification, original reservation and provider submission are idempotent. Uncertain provider submission is retained for inspection instead of silently submitting another job. Current editing authorisation and uploader scope are checked on upload routes. Source signatures and R2 object metadata protect internal reads.

Existing R2 multipart/archive and Drive foundation remains. Existing TUS sessions and published/legacy playback remain readable. This checkpoint does not retrofit missing originals into legacy records. Owner inventory now reports provider-only gaps, verified owned originals and changed/missing archive evidence.

Four provider contracts cover Cloudflare Stream, Mux, Bunny Stream and AWS MediaConvert. A pure, non-executing Mux ingest request builder validates the retained source and signed playback policy. Alternate contracts remain unconfigured. Comparison and finite acceptance plan: NEXT15-VIDEO-PROVIDERS-20261008.md.

## Integration

Apply drizzle/0050_media_original_receipts.sql. Central Command owns drizzle/meta/_journal.json; append index 50 in sequence with the other assigned migrations. The journal is deliberately absent from this branch's changes. Do not deploy this branch with an unregistered migration. Root performs the full combined verification and deployment separately.

No package versions changed. No secret values are present in this handoff or evidence.

## Evidence

Final type checking and lint passed. Final focused suite: **134 passed, 0 failed** across original-retention, Academy media/moderation, Creator submissions, legacy Stream upload, recovery and webhook tests. Tests use synthetic fixtures, migrated local SQLite and simulated R2/provider services; they do not prove live provider or geographic performance.

Earlier node scripts/cloud-verify.mjs production build passed. Its suite had 1,219 passes, 10 failures and 10 skips. Nine failures were stale test fixtures and are fixed and covered by the final focused suite. One failure is the intentionally pending central migration-journal entry. No claim is made that the full verifier passed at this checkpoint or that its earlier build covers every final edit. Exact log paths and hashes: NEXT15-MEDIA-VERIFICATION-20261008.json.

## Remaining live/infrastructure work

- Central migration registration and full combined verification.
- Synthetic acceptance in North America and early Asia plus owner-selected markets; actual first-frame, upload and buffering measurements have not been run.
- Provider credentials/configuration, provider execution, real provider webhook/recovery acceptance and an independently selected deployment remain separate.
- An ambiguous new provider-copy reservation requires inspection; automatic reconciliation into the new delivery receipt is not implemented.
- R2 originals are independently controlled from Stream encoding, but remain within Cloudflare. No second-cloud replica, legal retention lock, lifecycle deletion or restore drill was configured.
- Legacy records missing source originals remain explicitly flagged. Unbound original sessions are not yet included in the asset inventory.
- Live broadcast source retention is a separate path and is not implemented by this file-upload checkpoint.
- Data tariffs and customer prices are unset. Current provider prices are research inputs, not selected customer prices.

Follow-up: independently review every new upload/provider boundary and the finite regional acceptance plan after this checkpoint, preserving the existing approved layout and private/review gates.

## Boundary review follow-up

Original/archive-only progress no longer emits overall completion. Brand uploader copy now describes the retained-original flow accurately. Stream-copy acceptance verifies exact creator, asset, attempt, name and signed playback policy. Brand replay checks the previously attached archive and complete part-manifest checksum, so a sampled fingerprint cannot substitute different bytes or conceal a changed retained object. Final affected regression pass: **137 passed, 0 failed**, with typecheck and lint passing. Inert fixtures demonstrate lost-acknowledgement and browser-abort resume, source reuse for distinct encoding jobs and rejection of mismatched provider identity/policy. No live or regional acceptance is implied. Evidence: NEXT15-MEDIA-BOUNDARY-REVIEW-20261008.json.

## Preserved R2 and restore acceptance follow-up

The existing R2 processing path now rechecks current stored object, exact ETag, length, tenant/asset metadata and database attachment before allocating a new encode. Its claim repeats storage identity to reject concurrent source replacement. Existing encoding reconciliation and playback remain available while original storage is temporarily unavailable. Legacy inventory no longer reports verified coverage for a changed ETag or wrong tenant.

Final affected verification: **174 tests passed, 0 failed**, typecheck and lint passed. The additional restore fixture uses the real HMAC implementation and actual range-delivery handler to recover exact inert source bytes while no encoding asset is available. This proves application byte/authorization behavior in local fixtures, not live cloud storage or video decoding. Exact evidence: NEXT15-MEDIA-LEGACY-RESTORE-20261008.json.

NEXT15-REGIONAL-ACCEPTANCE-20261008.json fixes a bounded comparison matrix: US east/west plus Singapore/Tokyo in early Asia, two device types, two recorded network profiles and five repetitions, 80 samples per activated provider. It explicitly distinguishes proposed probe locations from actual runners and real mobile devices from simulation. Execution and regional measurements remain not_run. Current inert byte fixtures are not playable videos; ffmpeg/ffprobe and configured Playwright/Puppeteer are absent in this checkout, and no dependencies were installed. Root owns private testing deployment and any later fixture upload.
