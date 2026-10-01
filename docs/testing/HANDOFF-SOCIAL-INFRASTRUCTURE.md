# Social infrastructure prototype

One bounded local infrastructure checkpoint following the owner's approval to move forward with cloud-based social architecture.

Read ../../prototypes/social/README.md and ../architecture/social-infrastructure-decision.md. The actual prototype is isolated from the application entrypoint and has no deploy command/configuration. Production remains v98.

Implemented: SQLite-backed room transport, separate fixture publisher/reader credentials, read-only WebSocket clients, ordered persisted events, retry deduplication, removal propagation/redacted recovery and runtime restart. Local load tiers:100/1,000 connections. Local D1 feed:2,000 members,20,000 posts,20,000 follows; filtering/blocking/pagination and query plans.

Evidence is in evidence/SOCIAL-INFRASTRUCTURE. Full verifier and the standalone runtime script are run separately; the 81-file application suite does not itself execute this transport experiment. No production capacity or identity-verification claim follows from these results.

Next: person-verification assurance/provider and attestation lifecycle, plus a supported hosted real-time binding path. Existing Sites tool schemas did not establish Durable Object provisioning support. Centrifugo/PostgreSQL comparisons and hosted load tests remain open; no production migration or provider activation is required to retain this completed checkpoint.

Final verification: full Site identity/type-check/lint/build/81 test files passed; standalone local runtime checks passed. Results include 5,000 deliveries for the 1,000-client tier. This closes the local checkpoint only.
