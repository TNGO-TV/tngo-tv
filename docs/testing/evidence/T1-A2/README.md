# T1-A2: 1000 invitees

Depends on #61. Adds an all-or-nothing CSV preview/import with email/role/brand validation and duplicate checks, and a resumable D1 delivery queue. Owner-driven dispatch reads live SES GetSendQuota/GetAccount and reserves the global send slot atomically. Progress is persisted and polled; closing the page pauses dispatch. Raw invitation tokens are never stored in the queue. Failed sends remain explicitly failed and can be resent.

## Validation
Focused real SQLite/provider-fake tests cover RFC4180 rows, 1000-row limit, duplicate rejection, quota/sandbox blocking, concurrent send-rate reservations, provider acknowledgement and bounce/complaint failure. Full aggregate verification is recorded in T1-F.

## Blocked
This isolated workspace has no AWS environment credentials, AWS CLI or AWS configuration directory. Actual quota and sandbox status cannot be read; neither is invented. Dot must connect TNGO's existing server bindings: AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, SES_FROM_EMAIL, optional AWS_SESSION_TOKEN/SES_CONFIGURATION_SET. If sandboxed or below 1000/day, the exact owner action is **request SES production access and a quota of at least 1000 messages/day**. Keep the queue paused until readiness passes.

Bounce/complaint acceptance additionally needs the existing SES event publisher connected through an authenticated API destination/adapter to `/api/internal/beta/delivery-events`, with server-only SES_EVENT_TOKEN. Unsigned SNS is rejected. No production settings or secrets were read/changed and no mail was sent.

## Visual acceptance
Owner CSV/progress screenshots require a real isolated Clerk owner session; no identity bypass was added. Reuses `/studio/beta` from #61 and Foundations. OWNER TO CONFIRM: Import invitations, Preview, Queue invitations, Delivery, Pause, Send queued invitations. Migration: 0101. Draft, unmerged, not deployed.
