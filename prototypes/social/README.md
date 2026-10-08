# Isolated social infrastructure prototype

This folder is not imported by the production Worker or any app route. It is an executable design experiment, not a deployable community service. No production bindings, credentials, accounts or media are used.

Run from the repository root after the normal dependency installation:

```sh
node scripts/acceptance/social-infrastructure.mjs
```

The installed Miniflare/workerd runtime uses compatibility date 2026-05-22, the newest supported by this checkout's binary. A newer date was rejected during discovery; the production application's compatibility settings were not changed.

The harness compiles room.ts, creates local persistent SQLite-backed Durable Objects and a local D1 binding, and generates separate random reader and publisher credentials in memory. The Worker refuses requests unless the local-only flag, host and credential match. Only the authenticated publisher can create events; it supplies fixture content presumed approved. The caller's publisher marker is discarded. This demonstrates a transport boundary, not member authentication or moderation.

Tests cover room isolation, ordered delivery, duplicate retry, conflicting retry, read-only sockets, removal updates, redacted replay history, runtime restart, and broadcasts to 100/1,000 local clients. Five events per tier is a smoke/load experiment, not sustained capacity validation. Hibernation-compatible WebSockets are used, but eviction/hibernation billing and network failover are not measured.

The feed experiment uses 2,000 synthetic members, 20,000 posts and 20,000 follows (200 members each follow 100 authors). Fifty sequential local queries check publication filtering, outgoing/incoming blocks, and cursor pagination. Query plans are saved. IDs order the synthetic feed; production ordering must use a stable publication timestamp plus ID, and existing rights/access rules must be applied.

This is not ready for public use. Remaining work includes production hosting/bindings, member eligibility, moderation and appeals, bounded streaming request parsing, rate limits, credential/session lifecycle, durable publication/outbox integration, notification delivery, backpressure, retention, observability, regional load tests, sustained bursts and operational recovery. No verified-person or premium-membership claim is issued.

Evidence: docs/testing/evidence/SOCIAL-INFRASTRUCTURE/prototype.json.
