# Independent broadcast original spool — 8 October 2026

This increment implements a VPS byte-stream retention primitive in scripts/capture-broadcast-original.py. It is not connected to Broadcast Studio, a trusted RTMPS listener, Cloudflare input, or any provider. The current broadcast workflow still exposes the existing direct provider ingress; this checkpoint does not close that gap or alter its UI/start gates.

## Implemented behavior

The caller supplies an exact TNGO Originals event/version/provider-input/source-session context and binary stdin. Only the established org_tngo/channel_tngo_originals encoder-ingress scope and supported container labels are accepted. The trusted controller must derive and authorize that context; the script does not authenticate an owner, validate a current database event/version, parse a container, or prove source provenance by itself.

Each bounded segment is created exclusively in a new private attempt directory, fsynced, and accompanied by an ordered SHA256 byte/offset receipt. The segment directory and receipt are fsynced before the first corresponding downstream write. An optional stdout sink receives those exact retained bytes. Output acknowledgements mean the local pipe accepted them; they never mean provider ingestion or delivery succeeded. Default segments are at most1MiB and one attempt is bounded to20GiB.

Original and receipt files are mode0600 and directories0700. Verification checks exact expected context, receipt chain/state/fields, ordered offsets/lengths, actual segment checksums and bounded regular files. Symlinks, missing/substituted originals, cross-event/version/session/provider scope and contradictory receipts reject. Extra unreceipted files are listed separately.

No automatic resume or replay occurs: atomic new-directory ownership rejects an existing attempt, including simultaneous writers. On source/storage/downstream failure, the durable prefix remains inspectable. Partial downstream writes or abrupt process death remain ambiguous; source EOF is not whole-broadcast completion. No bytes or receipts are deleted. Storage limits fail closed before overflow reaches the sink.

The hash chain is integrity evidence, not a signature or immutable storage lock. A trusted controller must retain its exact receipt head and context separately. This primitive has no network client, credentials, RTMP listener, reservation, current database CAS, provider enablement, or paid provisioning.

## Validation

Twenty offline Python tests run through four canonical Node test groups. They include actual stdin/stdout child processes, a3,145,738-byte/four-segment roundtrip, exact reconstruction/SHA256, one-writer concurrency, crash by process kill, existing-attempt retry, storage fsync failures, short/partial sink writes, source disconnect, quota, substituted/missing originals, receipt tampering, context boundaries and symlink rejection. Every test sink write independently verifies the stored receipt and observes the prior file/directory/receipt fsync sequence.

The real synthetic pipe receipt is in evidence/BROADCAST-ORIGINAL-CAPTURE-20261008/pipe-roundtrip.json. It explicitly reports broadcastCoverage unverified, providerDeliveryVerified false and secondCloudCopyVerified false. No real media, identity, provider or live broadcast was used.

## Integration and remaining original criteria

Implemented and tested in the assigned VPS checkout; integration is Command-owned. No migration or package change. No deployment or production state changed.

Task14 remains open for the actual trusted RTMPS ingress→event-authorized recorder→provider pipeline, event start/stop/revocation/CAS and full-coverage reconciliation, protected archival inclusion/second-copy transport, historical provider-only originals recovery and actual selected-provider restore/re-ingest. Existing file-upload/legacy recovery evidence remains preserved. Task15 regional North America plus early Asia provider execution and owner-selected runtime/cost decisions remain unverified/unset. This checkpoint introduces no fake activation gate or replacement broadcast product.
