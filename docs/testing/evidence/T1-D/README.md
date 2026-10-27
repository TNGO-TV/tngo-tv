# T1-D: Account

Depends on earlier T1 packages. Implements Account and the three-column Social Settings layout, responsive phone/desktop/TV navigation, Clerk-managed profile/security, notification preferences, shared Social privacy/comments, blocked accounts, JSON ZIP export and a durable soft-delete → Clerk delete → 30-day purge batch. Account writes and deletion require a current account scope; stale account-switch requests fail before mutation.

Private preferences survive later Social onboarding. Existing followers-only privacy and Social notification choices are preserved. Profile edits delegate only name/bio to the existing service; no role/channel input is accepted. Messages remain disabled/design-only as instructed. Clerk's native security modal supplies authenticator setup/verification instead of dummy verification fields.

## Validation
Tests cover account-switch isolation, preferences/privacy round trips, future profile defaults, Clerk failure/404 retries, 30-day eligibility, full ordinary-member erasure against every base migration, R2 removal and new Academy related-row export/purge without touching another learner. Remaining shared identity/JSON pointers keep the job pending and report domain names; they never produce a false purged state. See `docs/account-deletion.md`.

## Blocked
Real isolated Clerk profile/security/deletion acceptance and authenticated 390/1440/1920 screenshots are unavailable. Full shared-record erasure still needs the domain hooks below. Primary-email changes across the existing email-bound beta/workspace/legacy records need identity-rebinding integration; this journey is not claimed complete. Large-account streaming exports beyond the explicit 10,000-row/20 MB limits remain a limitation.

## Needs from threads 2 and 3
Thread 2: shared channel membership/invitation/audit/publication erasure and verified-primary-email rebinding, retaining other people's rights/assets. Thread 3: shared instructor/course/legacy immutable commerce and external references; never erase other learners' entitlements. The job reports these domains pending.

## Needs from thread 4
GET `/api/account/preferences` obtains `scope`; PATCH preferences/unblock and POST profile/delete send it as `x-tngo-account-scope`. Clear snapshots on account switch. Notification keys: email/follow/reply/upload/course plus optional comment/hit/flip; honor them for push.

## Designs
[Account desktop](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-13878) · [phone](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=193-650) · [TV](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-14020)
[Social Settings phone](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT/TNGO-SOCIAL?node-id=22-61) · [desktop](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT/TNGO-SOCIAL?node-id=22-233) · [TV](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT/TNGO-SOCIAL?node-id=22-390)

Migrations: 0103, 0105, 0106. OWNER TO CONFIRM: TNGO member, Changes saved, Replies, Upload published, Course receipt, account error/status labels. Full aggregate verification is in T1-F. Draft, unmerged, not deployed.
