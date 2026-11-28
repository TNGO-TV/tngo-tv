# Event-bound broadcast original capture — 8 October 2026

This continues the byte-spool primitive from9d1e3d1 with a real current-event coordinator, private VPS file adapter and additive0062 receipt ledger. No existing direct RTMPS route, provider input, stream key, owner identity, real media, production database or deployment was changed.

Implemented source:
- drizzle/0062_broadcast_original_capture.sql
- lib/server/broadcast-original-capture.ts
- scripts/lib/broadcast-capture-spool.mjs
- scripts/capture-broadcast-original.py explicit recover mode
- Actual service/SQLite/private-spool and Python regression fixtures

## Current authority and durable receipts

A reservation pins organization/channel, exact event/version, owner, start-operation ID/key/version/request digest, provider input and ingest-secret identity/version. Only current owner request authority and active membership can reserve; current event/claim/input/secret/channel validity is rechecked at mutation time. Secret expiry/destruction rejects. Raw secret material never appears in a receipt or response.

One active session per event and one retained session per start claim prevent duplicate recorders. Stable-key retries return the same reservation without renewing a lease or granting forwarding. Heartbeats require exact session/event versions, current owner and a live60-second lease; expired leases do not silently reacquire. A legitimate starting→forwarding event transition preserves the same immutable source-session context. Replacing a start operation requires explicit interruption of the prior active session.

The coordinator reads actual stored journal entries through the private VPS adapter. Receipt hash chains, ordered offsets/lengths, exact context and current byte SHA256 are checked; Node Buffer views hash only their actual byte range. Receipt insertion and counter/head advancement are one atomic SQLite statement through the migration trigger. Failed authorization/CAS/progress triggers leave no partial receipt or counter. Immutable receipts retain observing owner/time/mode.

The private adapter resolves only a pinned session inside the configured owner-private root, rejects symlinks and nonregular/public/wrong-owner files, bounds reads to1MiB segments/8KiB receipts/32MiB journal and65,536 receipts, checks exact context and fsyncs original files/directories before reporting storage evidence. There is no network listener or default-success storage adapter. The actual request wrapper uses the existing requireStudioOwner/same-origin guard.

## Recovery semantics

Recovery rehashes existing segments, including idempotent segment receipt replays. It can preserve historical bytes after the event stops or the old live lease expires, using a currently authorized owner, without restoring a recording lease or forwarding authority.

A partial final journal line is recoverable only through explicit prefix recovery. Every complete preceding entry must verify; complete corrupt entries and any trailing data after a terminal footer reject. The result reports an uncommitted tail, ambiguous forwarding and committed-prefix scope. A source EOF is still not proof of complete broadcast coverage. Database receipt rows never claim provider acknowledgement; local sink acknowledgements remain distinct.

## Validation

55 focused canonical Node tests passed, zero failures/skips, covering29 coordinator cases plus existing broadcast routes/Studio/owner backup/encrypted original custody and the four Python test groups. The Python groups contain22 cases. Type-check, scoped ESLint and Python syntax checks pass.

Actual inert Python spool→private filesystem reader→real migrated SQLite receipt roundtrip and truncated-journal recovery reports are in evidence/BROADCAST-CAPTURE-COORDINATOR-20261008. Tests cover exact starts, stable retry, concurrent claims/receipts, lost acknowledgements, current-owner and account change races, stale event/lease, stopped/replaced input, destroyed/expired secret, altered start claim, missing/substituted originals, symlinks/context mismatch, atomic trigger failure, terminal replay and recovery after a legitimate event-version transition. The0062 upgrade preserves prior broadcast/claim/secret/channel/membership schema and rows; FK check is empty and integrity is ok. Root owns the full combined migration rehearsal.

The exact shared-schema appendix is schema-0062-appendix.txt. Command owns the SQL migrations, migration journal registration and integration. No shared file was edited here.

## Runtime state and remaining work

The tested path is a real local private file/service/database composition with synthetic authenticated identity and inert encoder bytes. There is still no trusted RTMPS listener, deployed ingress-to-recorder controller, authenticated Worker↔VPS capture transport, provider forwarding executor, event start/stop/revocation-to-recorder wiring or whole-event reconciliation. Existing direct provider ingress remains intact.

Reservations, heartbeat success and receipts always report forwardingAuthorized false where applicable, broadcastCoverage unverified and providerDeliveryVerified false. This is no fake activation gate. The next step is the actual trusted ingress/controller/recorder/provider pipeline, preserving the current route until that path is proven, then protected archival integration and selected-provider restore/re-ingest acceptance. Tasks14/15 remain open; no regional/provider/cost success is invented.
