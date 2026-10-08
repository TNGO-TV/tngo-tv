# Broadcast retained-original Cloudflare sink — 8 October 2026

This continues Task 14 on the existing media branch after 10ad80c. It does not switch the direct broadcast route or activate a provider.

## Implemented

- The private capture coordinator returns an exact current session/event/start-claim/provider-input/secret-version descriptor only after a durable accepted segment receipt exists. It returns secret identity, never secret contents. Owner, tenant, lease, event and receipt are rechecked after asynchronous observation.
- The new Cloudflare sink accepts the existing trusted secret reader contract, fixes the destination to the approved Cloudflare RTMPS endpoint, verifies current custody and the exact byte hash before every native write, rejects replay, and has no reconnect or automatic retry after an ambiguous native outcome.
- A small native copy adapter uses the existing pinned FFmpeg 8.1.2 libraries. H264 video and optional AAC audio are copied, not re-encoded. The stream key arrives only on inherited descriptor 3. It is absent from arguments, environment, regular files and returned diagnostics. TLS verifies the CA and hostname.
- Buffered source packets retain their timestamp pacing. Malformed timestamps use checked arithmetic; large future jumps fail closed. The helper terminates if its supervising process dies. Owner loss, abort, native failure, oversized diagnostics and premature exit stop the transport.
- Closing requires a source-EOF receipt, matching retained byte count, a successful native exit with the exact bounded completion report, and a final current-authority check. A native stdin acknowledgement or process completion never claims remote durable acceptance.

## Verification

115 affected actual migrated-SQLite/coordinator, executor, authority, reader and sink tests pass. TypeScript and focused ESLint pass with no changed-file warnings. Native helper compiles with -Wall -Wextra -Werror.

The final native image is sha256:7c0d170205553a4f6fa92c992bbd5e7ebeb64dbf7e06d48983675053bdd490ee. It retains the official MediaMTX base and existing FFmpeg/Node/Python versions; compiler dependencies are confined to the additive builder stage. No application package version changed.

Four final native scenarios pass in a 512 MiB / 1 CPU / 96 PID container with network=none, read-only source and no host ports:

1. Actual TLS encoder -> authenticated MediaMTX ingress -> copy-only reader -> fsynced Python original spool -> accepted SQLite receipts -> exact selected-provider sink -> native RTMPS loopback receiver. Final window: 21,176 independently retained bytes in 3 segments; 66 decoded retained video frames and 141 audio frames. The native copy report contains all 66 video/141 audio packets. The local receiver recording exposes only 64 video/139 audio frames. This is explicitly a decodable receiver excerpt, **not full remote recording equality or durable provider acceptance**.
2. A trusted certificate with the wrong hostname rejects the connection and creates no receiver recording.
3. Current owner revocation stops ingress, reader and provider writes; 13,908 independently retained bytes remain recoverable by the current owner. Recovery grants no forwarding authority.
4. Nine real native boundary probes reject empty/short/oversized/injected keys, empty/invalid FLV and terminate after supervisor process death.

The endpoint hostname is mapped to 127.0.0.1 only inside the isolated fixture. The fixture uses generated synthetic TLS credentials and existing tngo-system-test.mp4. There is no live Cloudflare call, real content upload, provider provision or production change.

## Preserved failures and corrections

- FFmpeg's generic /option file syntax did not accept RTMP AVOptions. The preset fallback silently failed to route the playpath. Both failed attempts are retained; the successful adapter uses libavformat directly.
- The native reader could start before MediaMTX had actually established its source. The harness now waits for native publisher readiness.
- An early unpaced receiver run produced insufficient recorded frames. The adapter now paces buffered packets; remote final-frame completeness remains explicitly unverified.
- The new descriptor initially returned stale authority when the event changed during its awaited receipt read. The original failing probe is preserved; the unchanged regression now rejects after the final exact binding check.

## Unchanged acceptance status and next implementation

Task 14 is still open because the current application start/stop operation needs a protected Worker-to-VPS control composition that binds the exact claim, event transition, native listener and selected provider transport. The current direct RTMPS route remains intact until that replacement is proved. This increment does not infer whole-event coverage from a bounded window or a claimed session.

The prior upload/import retention, source custody inventory and original restore/re-ingest implementation remains preserved (10ad80c and earlier). Historical provider-only originals are reported honestly; recovering unrecoverable historical sources or adding an unspecified second copy is not a new closure gate.

Task 15 still needs selected-provider runtime job/receipt validation and actual North America plus early Asia measurements. The approved Cloudflare/R2 foundation is retained. Mux and the existing four-provider evaluation remain preserved; tariffs and new runtime selections are not invented. No new provider-selection permission is required to continue the approved foundation.

No schema, migration, journal, root navigation, current direct-ingest or production settings were edited.

## Reproduce

Build the additive fixture with scripts/acceptance/broadcast-ingress/Dockerfile.provider. Use the isolated Docker limits above and the existing private .sites-runtime/capture-native-fixture directory. Run scripts/acceptance/broadcast-native-ingress.mjs with --provider, then --provider --provider-bad-host, then --provider --revoke. Run scripts/acceptance/broadcast-native-sink-boundaries.mjs in the same image.

Evidence/source hashes are in docs/testing/evidence/BROADCAST-CLOUDFLARE-SINK-20261008.

Official references consulted: [Cloudflare live input](https://developers.cloudflare.com/stream/stream-live/start-stream-live/), [FFmpeg protocols](https://ffmpeg.org/ffmpeg-protocols.html), [FFmpeg 8.1.2 OpenSSL hostname verification](https://github.com/FFmpeg/FFmpeg/blob/n8.1.2/libavformat/tls_openssl.c), [FFmpeg option parser](https://github.com/FFmpeg/FFmpeg/blob/n8.1.2/fftools/ffmpeg_opt.c).
