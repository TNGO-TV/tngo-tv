# Academy finishing: decisions and shared contracts

14 September 2026. Proposals for Central Command; not applied schemas, API additions, provider changes or publication authority.

## Current contracts preserved

- `lib/auth/customer.ts::safeAccountReturnTo` now admits the exact `/activate` page with query/hash. All other destination guards stay intact. This is the only changed shared auth helper; Central must integrate it with other owners' navigation work.
- Activation POST still requires the current platform owner authorization. Invalid JSON shapes now return `400 INVALID_USER_CODE`; successful response remains `{status:"approved",deviceName,platform}`. Device credentials retain their existing scopes. No new learner approval permission.
- Academy upload adapters continue calling the unchanged shared Stream reservation/lookup/token helpers. Reservation precedes provider creation; ambiguous creation stays in `provisioning`, never automatically creates a second transfer. Same account/key with different file identity returns 409. Refresh requires matching asset metadata and signed delivery; technical screening yields `manual_required`, not a content-safety approval. Human review and course publication remain separate.
- Opportunity creation/opening code is byte-for-byte unchanged from v81. Keep platform `audit_events`, not a substitution with channel audit. Preserve existing retry hashes and historical replay behavior; no opportunity or replay migration is proposed.

## D1 — exact timecode versus percentage

Current API: `POST /api/academy/learner/courses/{courseId}/progress` accepts `{lessonId,eventId,progressPercent,expectedVersion}`. It persists monotonic percentage and completion, not the media player's exact current time. Library reload and completion work; the UI does not promise second-accurate resume.

Central decision: accept percentage-only for the invited pilot, or commission timecode resume before inviting users who expect it. This is not silently redefined as complete playback resume.

If commissioned, proposed additive request fields are `positionMs` (nonnegative integer) and `mediaRevision` (server-issued immutable revision). Response adds `resume:{positionMs,mediaRevision,version}` to each entitled video lesson; old callers continue to receive/use existing percentage fields. Bind position to enrollment + lesson + published media revision, never to email or course alone. Position may move backward when seeking while completion remains monotonic. Include both new fields in event replay hashing; preserve old hash behavior when absent. Same event/different payload =>409; stale version=>409; wrong course/account/revision=>404 or revision conflict without exposing another lesson. Clamp against server-known duration. Apply seek after loaded metadata only when revision matches. Central assigns any migration number; no migration is included here.

## D2 — learner televisions

Central decision: keep the owner-only TV pilot or authorize a separately designed learner pairing policy. Current policy is preserved. Broadening approval alone would be insufficient: learner identity, enrollment authority, device scopes, revocation, shared-household behavior and Public's TV UI need an agreed contract. No request/response or scope addition is shipped for learners.

## D3 — playback revocation window

`createStreamPlaybackToken` currently requests expiry at issue time + two hours. Revoking/refunding/disputing access denies subsequent entitlement checks and token requests. An already issued Stream URL can remain usable until its expiry; application access revocation does not invalidate it immediately. Buffered/downloaded content is not retractable by this control.

Central decision: accept the bounded token window for the pilot or commission shorter-lived tokens with renewal and failure handling across Academy and Public players. Studios owns the shared Stream helper. If changed, agree a server-selected TTL and response `{manifestUrl,expiresAt}`; a client refresh must recheck entitlement, and denial stops future requests. Do not expose a client-selectable lifetime. No immediate-invalidation claim or unilateral TTL change in this assignment.

## D4 — creator accounting handoff, before financial launch

The validated Academy payment authority is the signed Stripe-test handler and persisted orders/entitlements. No new creator share, fee percentage, payout or duplicate accounting authority is introduced. Central/Studios must agree the accounting transport before live-money launch; it does not block an isolated free-course pilot.

Proposed internal outbox event (not a new public endpoint):

```json
{
  "schemaVersion": 1,
  "type": "academy.commerce.transition",
  "eventId": "stripe:event-id:order-id:transition",
  "providerEventId": "evt_…",
  "provider": "stripe",
  "mode": "test",
  "organizationId": "org_tngo",
  "orderId": "academy_order_…",
  "courseId": "programme_…",
  "instructorChannelId": "channel_…",
  "previousStatus": "processing",
  "status": "paid",
  "currency": "USD",
  "grossMinor": 2500,
  "refundedMinor": 0,
  "providerFeeMinor": null,
  "creatorShareMinor": null,
  "occurredAt": "ISO-8601 UTC"
}
```

Allowed transitions must mirror the authoritative persisted order states, including paid/refunded/disputed; ignore unpaid checkout returns. Amounts are integer minor units, currency normalized, cumulative refunds monotonic. Fee/share remain null until provider evidence and approved policy exist, never estimated from gross. Do not include email, credentials, checkout URLs or card details.

Academy would write the outbox entry in the same transaction as the authoritative state change, with a unique eventId. Studios consumes idempotently and responds internally `{eventId,status:"recorded"|"replayed",ledgerEntryId}`. Transient delivery failure retries the outbox, not the payment transition. Partial refunds/disputes append adjustments; never delete historical entries or auto-pay. Central must allocate shared schema/migration ownership and approve live-mode behavior separately. This proposal has no runtime implementation or inferred payout permission.
