# Protected booking operation transport

This candidate builds on mapping checkpoint8832646. Exact source hashes are in receipt.json.181 affected booking tests pass, including31 new bridge/CLI checks; scoped lint and standalone CLI bundle pass. Whole-lane typecheck still stops only on inherited missing Creator posting bridge. Command owns integrated canonical verification. Tests use actual handlers, services, journal and migrated SQLite plus synthetic native HTTP; they do not establish real Enterprise Appointment execution, notification suppression or unrelated-native-writer concurrency. Task5 stays OPEN. No deployment, migration applied live, credential access/config change or live native operation occurred.

## Ownership and public composition

Only existing journal file lib/server/instructor-booking-operations.ts changed; all other transport files are additive and booking-specific. Command owns existing public/native-commerce composition. The public service continues to prepare immutable0063 operations using current reviewed0064 mappings and native availability. In protected VPS mode, configure no direct native executor in the public service: preparation records the requested operation; protected pull executes it. Do not equate operation prepared/executing/confirmed with native booking booked; project actual bookingStatus request/booked/cancelled. Enable per-offering reserve/cancel only from mapping readiness and explicitly configured transport, never mere bridge token presence. No scheduled runner or automatic dispatcher was activated by this change.

createInstructorBookingOperations now additionally returns bridge.pull(operationId) and bridge.confirm(claim,receipt), for protected server composition only. They do not synthesize a Clerk session. The protected service supplies current mapping authority and requireReviewedMapping=true, enforcing exact mapping/proof in the atomic transition as well as before/after native observation. Existing browser prepare/get/advance behavior and40 journal regressions remain verified.

## Endpoint and protocol

POST /api/internal/odoo/booking-operations uses existing TNGO_ODOO_COMMERCE_TOKEN, rejects equality with CRM/catalog tokens, rejects Origin/query/content-encoding, bounds JSON at32768bytes and uses first-primary D1. Every response is private/no-store.

- mapping-read: exact operation,mappingId. Returns schemaVersion,mappingId,version,status,mapping.
- mapping-verify: exact operation,mappingId,expectedVersion,proof. Protected native proof refresh only; cannot change reviewed identity/config.
- pull: exact operation,operationId. Returns claimed with schemaVersion/operationId/version/claimToken/requestSha256/request, busy with retryAfterMs, or complete with safe operation projection. Existing immutable claim survives recovery. Active attempts have a30second guard.
- confirm: exact operation,claim,receipt,observation. Requires exact current claim/version/request bytes/hash, native receipt and current scoped native observation. Stale/foreign proof or lost authority fails. Confirmed replay acknowledges only the exact prior claim and receipt; it never posts again.

## VPS runner

createBookingOperationVpsBridge composes the fixed existing native reservation/cancellation adapters. It refreshes current mapping proof, pulls the exact claim, performs exact native receipt lookup first, then only the pinned idempotent native action when needed. A durable private journal retains pending confirmation before sending it; lost native or Worker replies recover without another native effect. Pending observation is refreshed without native mutation, including delayed Instructor approval. Invalid journal identity/operation/mapping fails closed.

The optional CLI integrations/odoo-candidate/bridge-service/booking-operations-cli.ts accepts explicit origin/operation/mapping IDs and numeric fixed native descriptors, using existing protected token/key readers and createFileStore. No key value/path override, host override beyond existing allowlist, arbitrary model/method, contact creation, action installation, listener or schedule. scripts/build-booking-operation-bridge.mjs builds the bundle only. Do not execute it against production while holds remain.

Native side effects cannot be undone when authority is revoked while the native request is already in flight. The bridge preserves an ambiguous local state and refuses false confirmation; later recovery requires valid exact authority. No claim is made that source/test completion is runtime activation or real customer acceptance.
