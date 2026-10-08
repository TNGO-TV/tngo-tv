# Native original capture ingress checkpoint — 8 October 2026

This increment connects a real isolated TLS publisher and native MediaMTX listener to the existing copy-only reader, supervised Python private spool, migrated SQLite coordinator and inert local sink. It does not replace the existing direct Cloudflare RTMPS flow or activate provider delivery.

## Implementation

- Exact current event/start claim/provider input/ingest secret identity+version/current owner binding gates every native authentication. Read-only authority tolerates concurrent heartbeat version changes, while mutative operations retain CAS.
- Native configuration limits the session to one publisher, one private local RTSP reader, exact session path and mandatory HTTP authority. Publisher replacement, arbitrary paths and built-in delivery/recording are disabled.
- The authority watchdog closes the session and aborts its native processes after current access is lost. Native RTSP DESCRIBE and SETUP use different IDs; current authority plus exact private credential and native maxReaders enforce the single reader.
- The reader copies encoded video and optional audio into FLV, retains backpressure, waits for successful nonempty native process exit before EOF and reports fixed generic failures without credentials or native diagnostics. Audio omission in the preliminary fixture adapter was corrected before this checkpoint.
- Low-bitrate supervised input flushes a durable bounded segment after 0.5 seconds of received data rather than waiting for 1 MiB or EOF.

## Evidence

92 focused checks pass, with no skips or failures. Type-check and canonical lint pass (78 existing warnings). The four Python group wrappers are included. Full combined verification remains Command-owned.

Actual isolated native final window: **21,722 bytes, four retained segments, 82 decoded video frames and 141 decoded audio frames**. Every sink write followed the exact original receipt and hash verification. The source was the existing system test clip encoded into an inert H264/AAC fixture. Retained originals are the copy-only received encoded stream in FLV; they are not claimed to match the source MP4 container or raw RTMP wire bytes.

Actual database-owner revocation: **14,063 bytes** retained and recoverable, native reader/listener stopped, executor rejected, no later sink writes. Recovery was performed after reactivating the same synthetic owner and did not grant forwarding authority. Initial decode failures and the earlier 17,984-byte/three-segment/72-frame video-only success are preserved separately, with their exact scope.

The image was pinned to official MediaMTX 1.21.1-ffmpeg by digest. Each disposable run had no external network or host ports, read-only source, 512 MiB memory, one CPU and 96 PIDs. TLS and publisher/reader credentials were ephemeral synthetic fixture values. No capture container remains running.

See evidence/BROADCAST-NATIVE-INGRESS-20261008/verification.json, native reports, source hashes and logs. The repository npm lint script includes generated runtime artifacts; the saved lint pass uses the exact canonical verifier exclusions.

## Remaining original Task 14/15 gaps

Protected current-event control transport, provider-specific output acknowledgement, provider job and restore/reingest receipt, whole-event retained coverage and any second-copy requirement still require actual implementation/acceptance. Real North America and early Asia measurements have not run. Existing approved Cloudflare/R2 is the next selected-provider foundation; stale provider-selection wording is not a reason to stop. Mux and other preserved evaluations remain references, not a new provider decision.

No schema or journal change is needed in this increment. No live media, production broadcast input, credentials or provider configuration changed.
