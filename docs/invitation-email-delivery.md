# Invitation email delivery

## Sender

TNGO sends email with Cloudflare Email Sending (owner, 8 Dec 2026). The production Worker has a `send_email` binding named `EMAIL`, added by `scripts/cloudflare-production-config.mjs`, which only allows the sender `no-reply@tngo.tv`. The tngo.tv zone is onboarded for Email Sending in the Cloudflare dashboard (Email Service → Email Sending), which adds the cf-bounce MX, SPF and DKIM records and a DMARC record. There are no keys or secrets. Without the binding, nothing is sent and nothing is reported as delivered.

Cloudflare manages bounces and complaints itself and suppresses those recipients; there is no delivery-event webhook. New accounts start with a daily quota that grows with good sending.

## Owner flow

At `/studio/invitations`, import a CSV with header `email,role,brand` and up to 1000 rows. Roles are viewer, brand, creator, instructor; Brand rows require an existing brand ID, slug or name. Preview checks every row, existing invitation and queued email before committing. Invalid/duplicate rows block committing the entire import. No CSV is delivered automatically during preview.

Start “Send queued invitations”. The owner-authenticated dispatcher reserves the global D1 send slot atomically and sends one message at a time, at most one per second by default. The page polls durable counts. Pause stops new attempts; an in-flight send completes. Closing the page pauses dispatch; reopening and starting resumes queued work.

Tokens are minted only at dispatch, stored as SHA-256 hashes, and expire 14 days later. The queue never stores raw tokens. Only a Cloudflare message id counts as sent. Failed/ambiguous attempts fail the invitation and permit an explicit resend; abandoned leases fail for owner review rather than duplicating a possibly delivered message.

## Template API

`sendTngoEmail(env, kind, {to, url})` sends through the `EMAIL` binding. Kinds: invite, welcome, email-verification, course-receipt, upload-published, upload-needs-changes. Each has plain text and one branded HTML action. Clerk still owns sign-up verification email.

Welcome is sent after committed invitation acceptance. Account email/upload/course preferences are honored for those categories; invitations and security messages are always sent.
