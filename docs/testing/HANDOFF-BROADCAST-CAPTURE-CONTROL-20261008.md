# Media capture controls checkpoint — 8 October 2026

Workspace `/srv/ammosync/workspaces/tngo-next15-media-20261008`, branch `codex/tngo-next15-original-recovery-20261008`. Continues base `865780327ebf730c540165e817a6d91902256f61`; exact frozen source hashes are in `evidence/BROADCAST-CONTROL-COMPOSITION-20261008/TESTED-SOURCE.json`. This checkpoint is not a stop gate or release authorization.

## Implemented

- Reproduced the suspected multi-destination finish defect through the real SQLite route: the aggregate destination update affected two rows but was checked against one. Completion now checks the exact selected destination count. A schema-valid synthetic second provider covers cardinality; endpoint provisioning restrictions are unchanged.
- Added the outbound-only VPS client/runtime, protected internal Worker endpoint, exact claim/event/current-owner controls, and immutable original segment/receipt storage in the existing private R2 binding. Conditional puts cannot overwrite originals. Worker readback and coordinator verification precede forwarding. The private local Python spool remains fsynced and recoverable.
- Owner Start queues a reserved capture when the source-only feature is configured. Provider transport starts only after an accepted exact original segment. Allocated migration 0065 records one immutable pending/completed/uncertain attempt per session; concurrency, lost responses and process loss cannot replay a start. Failed starts compensate the provider, preserve uncertainty, and release only matching operation locks for explicit owner reconciliation.
- Owner Stop works before input and during forwarding. Revocation/stale event/secret or storage failure stops the native reader/sink without deleting originals. Recovery rechecks every receipt/segment across the starting-to-forwarding event-version change, never regranting forwarding. Current-owner recovery remains separate from original-initiator live execution.
- Provider-secret transport requires accepted original custody and rechecks current binding after the secret read; no credential is installed or exposed in arguments/logs. The sink pins current execution identity while comparing immutable sourceEventVersion separately.
- Studio receives a non-secret captureQueued projection and enables keyboard-native Stop while waiting. Capture mode withholds the direct Cloudflare encoder credential because public protected ingress/access activation remains held. This source feature is not configured live.

## Tested and limitations

- 150 affected broadcast tests passed. An additional final run of the ten control tests verifies the queued projection and no private-field leakage. Actual owner and internal HTTP handlers, migrated SQLite, Python spool, client, recovery and runtime execute; R2 and provider API operations are explicit test adapters.
- Final TypeScript, lint and production build pass on the frozen source. `build-frozen.log` covers the final failed-start lock-release delta.
- Four native no-network/no-host-port cases use the existing pinned image: normal TLS capture/delivery, owner revocation, actual owner Stop route, and trusted-wrong-host TLS rejection. Read the freeze-native logs and copied JSON receipts for exact final bytes/frames. Listener, authentication, native reader, Python spool, protected HTTP route/SQLite, private secret transport and copy-only native sink execute. R2 is simulated; receiver frames are explicitly a partial excerpt. No live provider, durable remote acceptance, whole-event coverage or geographic measurement is claimed.
- Full lane verifier before final UI/recovery edits: typecheck/lint/build passed; 2002 tests,1984 passed,10 skipped,8 failed. All eight failures concern contiguous migration/journal expectations: Media lacks integration-owned0061/0063/0064 and Command must register0065. Do not attribute this run to the later final delta or call it a full pass. The last complete combined integration pass remains bb040e397f73cff3e8c2ff6f3f926666aa33f831 (2468 pass,1 expected platform skip,0 fail).
- Desktop/mobile browser harness is implemented but did not execute: Chromium1243 with chromiumSandbox:true exits SIGABRT with “No usable sandbox!”. No security settings were changed and no unsandboxed fallback was used. Browser acceptance is still pending.
- Initial /tmp write EDQUOT (-122) prevented the first bridge test run. Private scratch inside this existing workspace resolved it; no caches/backups were purged. Failed logs are preserved.

## Integration contract and preserved state

Command owns the SQL migrations, the migration journal, complete-chain rehearsal and combined verification. Media owns candidate `drizzle/0065_broadcast_capture_control_attempts.sql`; SHA256 341efcc4cf152eb8a74321f19b21baa857c170e904bbe8b3d1247a6a5cd45df4. The table references capture sessions/events/start claims, binds first accepted segment and current actor, permits one pending-to-terminal transition, and prevents deletion. No live migration was applied.

Shared changes: broadcast collection/event/ingest routes, existing capture coordinator, capture env type fields, and the existing Broadcast Studio page. No Academy media, Brand upload-origin cleanup, root navigation or branding files were edited. Command owns shared integration.

Only optional source fields TNGO_BROADCAST_CAPTURE_ENABLED/TOKEN/OWNER_EMAIL were added; no token/config was created or changed. The existing untracked Python cache remains untouched. A tracked tsconfig.tsbuildinfo cache changed during the initial typecheck and is left preserved outside the source commit; the VPS checkpoint must include its overlay. Do not reset or discard it.

## Remaining original criteria and holds

Acceptance remains8/15:2,3,4,6,7,9,11,13. Tasks14/15 remain open. Continue integration fixes/review, supported browser acceptance, and actual selected-provider/regional evidence when the established environment supplies it. No new paid provider/runner, substitute workspace, fabricated measurements, impossible-history recovery or unspecified second-copy gate is inferred.

All live deployment/domain/DNS/remote-control action2/access expansion/Academy redesign/Tervory/unrelated-project/security/credential/billing/backup purge/alternate-destination holds persist. Production tngo.tv -> Worker tngo-tv and org_tngo/company1/website1; Shot Bonus company3 is separate with no further operation. Recovery timers unchanged. Old chats remain read-only.

## Original Task14/15 criteria retained verbatim from rollover

### 14. Enforce independent original retention on every upload path — OPEN

1. Every new Brand, Academy and other upload/import path stores an independently controlled original with exact identity, ownership, byte size, integrity/provenance and a durable receipt before provider delivery.
2. Resumes, cancellation, retries, duplicate submissions, corruption and changed/missing/cross-company originals fail safely; provider-only copies never satisfy retention.
3. Existing playback preserved; historical gaps visible; actual retained-object restore/re-ingest acceptance separately evidenced.

Completed increment: File/import original retention, exact Cloudflare lost-ack reconciliation, authenticated native ingress and custody-bound copy-only Cloudflare sink are integrated.

Remaining original work: Protected start/stop/control composition is unfinished. Multi-output finish-row suspicion is unproven. Historical missing originals remain visible, not a new closure gate; actual remote durability is not inferred.

Evidence: docs/testing/HANDOFF-BROADCAST-CLOUDFLARE-SINK-20261008.md; docs/testing/evidence/BROADCAST-CLOUDFLARE-SINK-20261008

### 15. Implement and test the agreed3–4-provider cloud delivery strategy, includingMux evaluation and priority-market playback tests — OPEN

1. Official current evaluation of3–4 cloud-leading provider options includingMux, cost/encoding/storage/delivery/security/retention and operational tradeoffs.
2. Provider-neutral job/receipt/playback adapter with verified original prerequisite, failures/retries and owner-selected provider configuration; no new paid resources/accounts inferred.
3. Measured playback/latency/error evidence in North America plus early Asia and other chosen markets, with honest distinction between fixture tests and real regional probes; migration/fallback/recovery verified.

Completed increment: Existing four-provider evaluation and provider-neutral contracts, retained-byte recovery and isolated sink are preserved.

Remaining original work: Actual selected-provider runtime/receipt and North America plus early Asia measurements; do not claim fixture data are regional results or infer new paid provisioning.

Evidence: docs/testing/NEXT15-VIDEO-PROVIDERS-20261008.md; NEXT15-REGIONAL-ACCEPTANCE-20261008.json


