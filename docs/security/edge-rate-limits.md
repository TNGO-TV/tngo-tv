# Edge rate limits for release-owner configuration

These are proposed rules; this change does not write Cloudflare settings.
Apply after review to `tngo.tv` and `shop.tngo.tv`, preserving existing authenticated
and machine/webhook boundaries.

| Expression scope                   | Suggested rule                                                            | Application fallback                                           |
| ---------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------- |
| POST `/api/v1/analytics/outbound`  | Per source IP: 60 requests / 60 seconds, block 60 seconds                 | Atomic D1 budget of 60 / minute; HTTP 429 with Retry-After: 60 |
| Public enquiry / onboarding writes | Per source IP: 10 / minute; managed challenge, then application Turnstile | Production hosts return 503 if Turnstile is unconfigured       |
| GET `/api/health`                  | Cache bypass; conservative per-IP monitor allowance                       | SELECT 1 only; no configuration, identity or schema disclosure |

Use Cloudflare's actual connecting IP, not a user-supplied forwarded-address header.
The outbound fallback stores only a SHA-256 address key in the existing rate-limit
table, namespaced `outbound:`. It expires old buckets after 24 hours in bounded
cleanup batches. Missing edge addresses share a restrictive bucket. It runs after
same-origin/referrer checks and before body parsing or click recording. Failures
return a private/no-store 503 and never bypass the quota.

Do not apply browser challenges to machine/webhook routes, payment callbacks or
owner backup jobs. Keep production rule IDs and credentials out of this document.
Test rule behavior with neutral requests after the release owner authorizes it;
local quota tests do not prove an edge rule is active.
