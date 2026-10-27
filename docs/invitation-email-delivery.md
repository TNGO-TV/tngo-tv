# Invitation email delivery contract

Status: implemented locally, **not accepted for sending**. The isolated workspace has no AWS environment credentials, AWS CLI or AWS configuration directory. GetSendQuota/GetAccount cannot be read here without supplying TNGO's existing sender bindings. No credentials have been requested, changed or printed; no invitation has been sent by this development run.

## Existing sender bindings Dot must connect

Names only: `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, optional `AWS_SESSION_TOKEN`, `SES_FROM_EMAIL`, optional `SES_CONFIGURATION_SET`. Keep them in the hosted Worker settings; never put values in Git, PRs or browser code. The sender supports commercial AWS regions; PostHog remains US-only independently.

GET `/api/studio/invitations/dispatch` runs the SES Query API GetSendQuota and SES v2 GetAccount using AWS Signature V4. It reports production access, sending status, daily quota, sent messages and send rate. Before starting the queue, confirm production access and at least 1000 messages/day. If sandboxed or below that quota, the exact owner action is to **request SES production access and a daily quota of at least 1000**. No sandbox or quota value is invented in this report. Exhausted daily quota pauses the queue; previously sent messages count against it.

## Owner flow

At `/studio/invitations`, import a CSV with header `email,role,brand` and up to 1000 rows. Roles are viewer, brand, creator, instructor; Brand rows require an existing brand ID, slug or name. Preview checks every row, existing invitation and queued email before committing. Invalid/duplicate rows block committing the entire import. No CSV is delivered automatically during preview.

Start “Send queued invitations”. The owner-authenticated dispatcher reads live quota before each attempt and reserves the global D1 send slot atomically. It sends at most one message per request, no faster than SES permits, with a conservative ceiling of one per second. The page polls durable counts. Pause stops new attempts; an in-flight send completes. Closing the page pauses dispatch; reopening and starting resumes queued work. This is a D1 queue with owner-driven dispatch, not a configured Cloudflare Queue or new server cron.

Tokens are minted only at dispatch, stored as SHA-256 hashes, and expire 14 days later. The queue never stores raw tokens. Only SES MessageId acknowledgement counts as sent. Failed/ambiguous attempts fail the invitation and permit an explicit resend; abandoned leases fail for owner review rather than duplicating a possibly delivered message.

## Bounce and complaint destination

The code accepts authenticated SES event JSON at `/api/internal/email/delivery-events`. Dot must connect the existing SES configuration-set event publisher through an authenticated API destination/adapter and supply the server-only `SES_EVENT_TOKEN` (at least 32 random characters) in a Bearer header. Direct unsigned SNS bodies are intentionally rejected; this route does not auto-confirm SNS subscriptions.

Accepted shape: `eventType` is Bounce or Complaint; `mail.messageId` is the SES MessageId. The matching queue row and unused invitation become failed atomically. A delivery event never grants a role or revokes a consumed account grant. Wiring and real bounce/complaint acceptance remain blocked until this destination is connected.

## Template API

`sendTngoEmail(env, kind, {to, url})` uses the existing SES sender. Kinds: invite, welcome, email-verification, course-receipt, upload-published, upload-needs-changes, feedback-received. All wording is OWNER TO CONFIRM. Each has plain text and one branded HTML action. Only TNGO and the existing test-site origins are allowed. Clerk still owns verification email; the fallback template does not replace Clerk's verification protocol.

Welcome is sent after committed invitation acceptance; feedback acknowledgement follows saved feedback. Thread 2 must call upload review notifications after committed transitions; thread 3 must call receipts only after confirmed Stripe test enrolment, deduplicating webhook retries. Account email/upload/course preferences are honored for those categories; invitations and security messages remain available.
