# Social infrastructure checkpoint

Baseline: fddd185, live Site v98. Scope: local runnable Cloudflare transport and relational feed prototype; production application unchanged.

## Decision after this checkpoint

Keep Cloudflare Workers, D1 and R2 as the existing foundation. Do not provision another database based on projected social features alone. D1 remains a candidate for the first bounded social pilot, subject to hosted concurrency/volume tests. PostgreSQL remains the alternative if measured query/writer limits or data growth justify it.

Durable Objects now has an executable local prototype and remains the Cloudflare-native transport candidate. Centrifugo remains the open-source alternative. No head-to-head comparison has been completed and neither transport is selected or deployed for members.

## Hosting investigation

- .openai/hosting.json declares the existing Site, DB and BUCKET only.
- vite.config.ts injects local D1/R2 bindings; worker/index.ts has no Durable Object class or namespace binding.
- build/sites-vite-plugin.ts packages hosting metadata and migrations; this is not evidence that arbitrary binding declarations are supported by the hosted publishing service.
- The inspected native Sites publishing/environment tool schemas do not expose provisioning of Durable Object namespaces, Queues or Hyperdrive. This means support is unverified through this workflow, not that Cloudflare lacks these products.
- Native Site inspection confirmed v98 at tngo.tv. No live infrastructure, access policy, environment values or production database contents were modified or queried for this experiment.

Before a hosted prototype, establish a supported binding/deployment route. If existing Site hosting cannot expose the needed resources, evaluate a separate TNGO-controlled real-time Worker/service with an authenticated application connection. Do not migrate the working Site merely to run the experiment.

## Implemented and tested

prototypes/social/room.ts uses a SQLite-backed object per room and hibernation-compatible WebSockets. Approved fixture events are persisted before broadcast. Reader credentials cannot grant publisher access by supplying a header. Message IDs deduplicate retries; conflicting retries are rejected. Removal emits an event and removes the original body from recovery history. A runtime restart proves persisted history survives process disposal/recreation.

scripts/acceptance/social-infrastructure.mjs runs the actual local workerd runtime through Miniflare. It tests 100 and 1,000 connected clients with five messages each and validates every expected delivery. There are no external viewers or actual user messages.

The local D1 experiment stores 2,000 member IDs, 20,000 posts and 20,000 follow edges. Indexed joins produce a 20-item feed with published-content filtering, blocks in both directions and stable synthetic-ID pagination. Both blocked authors are first shown to be candidates without the block filter, avoiding a vacuous assertion. Fifty queries collect local latency and the SQLite query plan.

The query plan uses indexes for follows, author/publication posts and blocks, but still sorts the combined followed-author result using a temporary B-tree. Test high-follow-count members and larger author histories before adopting this query shape for production; a precomputed inbox/feed may be warranted later.

Final measured timings are in ../testing/evidence/SOCIAL-INFRASTRUCTURE/prototype.json. They include local harness overhead and must not be advertised as Internet latency, supported audience size, cloud p95 or a cost estimate. Five broadcasts do not establish reliability under a sustained event, reconnection storm or backpressure. These tests do not replace real member authentication, verified-person eligibility or production content-access checks.

## Next acceptance work

1. Implement person-verification attestations separately from Clerk email verification and paid entitlement; choose the required assurance/provider first.
2. Confirm a supported hosting path for the real-time prototype and background jobs. Keep all prototype credentials local until replaced by scoped, expiring application-issued sessions.
3. Run hosted database and transport experiments at agreed peak workloads, then compare Centrifugo under the same conditions if self-hostability remains a selection priority.
4. Measure sustained traffic, bursts, recovery, slow consumers, moderation outages, regional latency, storage growth and projected billing. Include 5,000 viewers only after smaller tests and service limits permit it.
5. Integrate the selected transport with TNGO-owned persistent discussions and central moderation. No brand-specific policies or separate brand moderation systems.

## Primary references

- Cloudflare Durable Objects WebSocket example: https://developers.cloudflare.com/durable-objects/examples/websocket-hibernation-server/
- SQLite storage and transactions: https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/
- D1 limits: https://developers.cloudflare.com/d1/platform/limits/
- Centrifugo source: https://github.com/centrifugal/centrifugo

The first two were consulted during implementation. Prototype API types were checked against the installed Cloudflare workers types and Miniflare declarations.
