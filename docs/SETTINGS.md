# Runtime settings

Required means the named feature needs the setting. Bindings are runtime resources. The owner settings check reports presence only.

| Name                                   | Purpose                                                                          | Feature                        | Requirement                 | Handling |
| -------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------ | --------------------------- | -------- |
| `ASSETS`                               | Serve static files                                                               | Site delivery                  | Required                    | Plain    |
| `BRAND_PACK_SIGNING_SECRET`            | Sign time-limited upload tokens for Brand Onboarding Packs                       | Brand Onboarding Packs         | Optional                    | Secret   |
| `BUCKET`                               | Store private objects in R2                                                      | Media and course storage       | Required                    | Plain    |
| `DB`                                   | Store application records in D1                                                  | Core database                  | Required                    | Plain    |
| `E2EE_RELAY`                           | Volatile recipient relay; never persist payloads in DO SQL/KV                    | Opt-in encrypted messaging     | Required for feature        | Plain    |
| `EMAIL`                                | Send email from no-reply@tngo.tv (Cloudflare Email Sending binding)              | Invitations, welcome, leads    | Required                    | Plain    |
| `IMAGES`                               | Transform uploaded and published images                                          | Image delivery                 | Required                    | Plain    |
| `MUX_SIGNING_KEY_ID`                   | Select the playback signing key                                                  | Signed Mux playback            | Required                    | Plain    |
| `MUX_SIGNING_PRIVATE_KEY`              | Sign viewer-scoped playback tokens                                               | Signed Mux playback            | Required                    | Secret   |
| `MUX_TOKEN_ID`                         | Identify the Mux API credential                                                  | Mux uploads, live and captions | Required                    | Secret   |
| `MUX_TOKEN_SECRET`                     | Authenticate the Mux API credential                                              | Mux uploads, live and captions | Required                    | Secret   |
| `MUX_WEBHOOK_SECRET`                   | Authenticate Mux webhook callbacks                                               | Mux processing status          | Required                    | Secret   |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`       | Render the browser verification widget at build time                             | Submissions, free viewing      | Optional                    | Plain    |
| `POSTHOG_PROJECT_KEY`                  | Identify the event ingestion project                                             | Product analytics              | Required                    | Plain    |
| `SHOP_2A_API_KEY`                      | Authenticate the dedicated 2A store payment gateway                              | Store 2A checkout              | Optional                    | Secret   |
| `SHOP_2A_PAYMENT_PROVIDER`             | Select the dedicated 2A store payment gateway (authorize_net, nmi, fortis)       | Store 2A checkout              | Optional                    | Plain    |
| `SOCIAL_DISPATCH_ENABLED`              | Enable external publishing dispatch                                              | Brand Studio dispatch          | Optional                    | Plain    |
| `STRIPE_TEST_CHECKOUT_ENABLED`         | Enable sandbox checkout                                                          | Academy checkout               | Required                    | Plain    |
| `STRIPE_TEST_PUBLISHABLE_KEY`          | Initialize the checkout client                                                   | Academy checkout               | Required                    | Plain    |
| `STRIPE_TEST_SECRET_KEY`               | Authorize server-side payment requests                                           | Stripe sandbox payments        | Required                    | Secret   |
| `STRIPE_TEST_WEBHOOK_SECRET`           | Authenticate payment events                                                      | Stripe sandbox webhooks        | Required                    | Secret   |
| `TNGO_APP_STORE`                       | Remove the Store from the phone app when exactly off; default on                 | Phone app Store tab            | Optional                    | Plain    |
| `TNGO_BACKUP_ENABLED`                  | Enable time-limited backup requests                                              | Owner backup                   | Required                    | Plain    |
| `TNGO_BACKUP_SHA256`                   | Check the backup credential digest                                               | Owner backup                   | Required                    | Secret   |
| `TNGO_BACKUP_UNTIL`                    | Set the backup authorization expiry                                              | Owner backup                   | Required                    | Plain    |
| `TNGO_BOOTSTRAP_OWNER_EMAIL`           | Identify the initial Studio owner                                                | Studio bootstrap               | Required                    | Secret   |
| `TNGO_E2EE_ENABLED`                    | Enable encrypted messaging only when true and relay binding exists; defaults off | Opt-in encrypted messaging     | Optional                    | Plain    |
| `TNGO_FREE_BLOCKED_ASNS`               | Add networks to the built-in datacenter block list                               | Free viewing                   | Optional                    | Plain    |
| `TNGO_FREE_COUNTRIES`                  | Replace the free-viewing country list (ISO codes)                                | Free viewing                   | Optional                    | Plain    |
| `TNGO_FREE_DAILY_DEVICE_VIDEOS`        | Full films per browser per day (default 3)                                       | Free viewing                   | Optional                    | Plain    |
| `TNGO_FREE_DAILY_IP_VIDEOS`            | Full films per network per day (default 10)                                      | Free viewing                   | Optional                    | Plain    |
| `TNGO_FREE_MIN_BOT_SCORE`              | Lowest Cloudflare bot score allowed to play free (default 30)                    | Free viewing                   | Optional                    | Plain    |
| `TNGO_FREE_STRICT_COUNTRIES`           | Countries checked before every free play (default PH TH)                         | Free viewing                   | Optional                    | Plain    |
| `TNGO_GEO_CURRENCY_ENABLED`            | Select visitor currency by geography                                             | Commerce pricing               | Optional                    | Plain    |
| `TNGO_PREROLL_MAX_SECONDS`             | Longest pre-roll that may be booked (default 30)                                 | Pre-rolls                      | Optional                    | Plain    |
| `TNGO_PREROLL_SKIP_AFTER_SECONDS`      | Seconds before a free viewer may skip a pre-roll (default 5)                     | Pre-rolls                      | Optional                    | Plain    |
| `TNGO_SPONSOR_READ_MAX_SECONDS`        | Longest in-video sponsor read, in seconds (default 60)                           | Sponsor reads                  | Optional                    | Plain    |
| `TNGO_SPONSOR_READS_LONG_MAX`          | Sponsor reads allowed in a long video (default 2)                                | Sponsor reads                  | Optional                    | Plain    |
| `TNGO_SPONSOR_READS_LONG_MINUTES`      | Minutes from which a video counts as long (default 20)                           | Sponsor reads                  | Optional                    | Plain    |
| `TNGO_SPONSOR_READS_SHORT_MAX`         | Sponsor reads allowed in a shorter video (default 1)                             | Sponsor reads                  | Optional                    | Plain    |
| `TNGO_MEDIA_RECOVERY_TOKEN`            | Authenticate recovery jobs                                                       | Media recovery                 | Required                    | Secret   |
| `TNGO_MEDIA_SOURCE_SIGNING_SECRET`     | Sign time-limited source URLs                                                    | Media ingestion and playback   | Required                    | Secret   |
| `TNGO_SOCIAL_TOKEN_KEK_V1`             | Encrypt stored provider credentials                                              | Channel and Drive connections  | Required                    | Secret   |
| `TNGO_SOCIAL_TOKEN_KEK_VERSION`        | Select the current envelope write key version (1–1000, default 1)                | Channel and Drive connections  | Optional                    | Plain    |
| `TNGO_STRIPE_ADAPTIVE_PRICING_ENABLED` | Override the geographic pricing default                                          | Stripe adaptive pricing        | Optional                    | Plain    |
| `TNGO_DIRECTOR_OPLI`                   | Trusted offline tenant-session service binding; absent by default                | Studio Director                | Optional                    | Binding  |
| `TNGO_STUDIO_DIRECTOR_ENABLED`         | Show the owner-only Director view only when true; defaults off                   | Studio Director                | Optional                    | Plain    |
| `TNGO_PUBLIC_INDEXING_ENABLED`         | Allow public indexing only when exactly true; default off                        | Public search indexing         | Optional                    | Plain    |
| `TURNSTILE_SECRET_KEY`                 | Verify submission tokens with Siteverify                                         | Submissions, free viewing      | Optional                    | Secret   |
| `YOUTUBE_OAUTH_CLIENT_ID`              | Identify the OAuth client                                                        | YouTube connection             | Required                    | Plain    |
| `YOUTUBE_OAUTH_CLIENT_SECRET`          | Exchange OAuth authorization codes                                               | YouTube connection             | Required                    | Secret   |
| `TNGO_EMBED_CLIENTS`                   | Channel IDs and approved embedding origins indexed by publishable client key     | Official channel embeds        | Required for embeds         | Plain    |
| `TNGO_ZINZAN_ENABLED`                  | Enable external embed product timelines for configured stores                    | Official channel embeds        | Optional                    | Plain    |
| `ZINZAN_TIMELINE_URL`                  | HTTPS base URL for external embed product timelines                              | Official channel embeds        | Required for embed shopping | Plain    |
| `ZINZAN_OPEN_TO_ALL_CHANNELS`          | Offer Zin.Zan beyond the founding brands                                         | Zin.Zan in Brand Studio        | Optional                    | Plain    |
| `ZINZAN_SHOPPER_ORIGIN`                | HTTPS origin for authorized film shopping requests                               | Zin.Zan member player          | Required for shopping       | Plain    |
| `ZINZAN_TANK_URL`                      | Address Tank's Zin.Zan service doors (HTTPS origin)                              | Zin.Zan channel link           | Required                    | Plain    |
| `ZINZAN_TNGO_SERVICE_TOKEN`            | Authenticate Brand Studio to Tank's service doors                                | Zin.Zan channel link           | Required                    | Secret   |
| `TNGO_VAULT_URL`                       | HTTPS base URL for the offsite 3-executive contact vault (write-only/purge)      | Executive contact vault        | Optional                    | Plain    |
| `TNGO_VAULT_INGEST_TOKEN`              | Write-only/purge bearer token for the offsite 3-executive contact vault          | Executive contact vault        | Optional                    | Secret   |
| `TRIGGER_CUSTOMER_ISSUER`              | HTTPS OIDC issuer for Tervory Trigger Customer Sign-In                           | Trigger customer sign-in       | Optional                    | Plain    |
| `TRIGGER_CUSTOMER_CLIENT_ID`           | Public OIDC web client ID for Trigger Customer Sign-In                           | Trigger customer sign-in       | Optional                    | Plain    |
| `TRIGGER_CUSTOMER_MOBILE_CLIENT_ID`    | Public OIDC native mobile PKCE client ID for Trigger Customer Sign-In            | Trigger customer sign-in       | Optional                    | Plain    |
| `TRIGGER_CUSTOMER_ORG_ID`              | Optional native organization ID pin for Trigger Customer Sign-In                 | Trigger customer sign-in       | Optional                    | Plain    |
| `TRIGGER_OWNER_SUBJECTS`               | Comma-separated native Trigger subject IDs granted Studio owner access           | Trigger customer sign-in       | Optional                    | Secret   |

| `TNGO_BOOTSTRAP_OWNER_ACCOUNT_ID` | Exact verified account subject allowed to initialize an empty Studio | Studio bootstrap | Required for first initialization | Variable |

Email goes out through Cloudflare Email Sending: the `EMAIL` send_email binding, added by scripts/cloudflare-production-config.mjs, sending only from no-reply@tngo.tv. It needs no keys. Academy lead notices go to `TNGO_BOOTSTRAP_OWNER_EMAIL`. The owner can pass `batchSize` (1–25, default 1) and `perSecond` (0.1–100, default 1) on POST /api/studio/invitations/dispatch. Cloudflare's daily quota can stop a batch; the rest stays queued. Stop between batches and resume against the same queue. A failed or unacknowledged delivery is retained for review.

## Opt-in encrypted messaging

Encrypted messaging is off unless `TNGO_E2EE_ENABLED` is exactly `true` and the
`E2EE_RELAY` Durable Object binding is present. The owner settings endpoint is
server-authorized and reports presence booleans only; presence is not a delivery
or readiness guarantee. Existing messaging remains available. Encrypted
conversations never fall back to plaintext, and Public Event rooms are not private.

The release owner must separately export `EphemeralMessageRelay` from
`lib/server/social-messages.ts` through the Worker entry, register its Durable Object
class, and add the binding before considering an explicit enablement. No production
configuration or secrets are changed by this feature branch. The class uses only
in-memory Maps and expiry timers: **never persist relay payloads in D1, DO SQL or DO
KV**, including `storage.put`. SQLite-backed DO SQL and KV have provider recovery
history. D1 migration 0244 contains only public device and conversation metadata.

Recipient-authenticated ACK removes the live queued envelope immediately. Undelivered
envelopes expire after at most 60 seconds. A restart loses both queued envelopes and
ACK tombstones; accepted or queued does not mean Delivered. The encrypted local
outbox retries identical envelopes while the client is running and before their
original expiry. If an offline recipient misses a restart and no retry reaches it
before expiry, delivery is lost and remains unconfirmed; a new explicit send is
required. There is no guaranteed offline delivery, durable receipt or claim of
provider physical erasure.

The isolated test restarts actual local workerd with the same persistence directory
and verifies no recovered envelope, empty internal KV, no application relay tables,
and no false ACK. The runtime eviction helper timed out on the live expiry timer's
active reference, so this is local restart evidence, not hosted eviction acceptance.
Before enabling, the release owner must validate actual Expo session claims,
physical iOS/Android storage and reinstall behavior, hosted lifecycle/observability,
and Track 3's use of `clearAccountE2eeData(accountId)` for local account cleanup.
Noble primitive audit history does not establish an independent audit of this
composed protocol; SecureStore does not make X25519 keys hardware-resident, and
browser storage has no hardware-backing guarantee.

## Membership payment methods

In Stripe Billing Portal settings, configure the default portal for payment-method updates only. Disable subscription changes, cancellations, invoice history and customer profile changes there. Use the Stripe-hosted billing domain and set the return URL to `https://tngo.tv/account/billing`. Configure the test account for the current application and repeat this configuration only for a separately authorized live launch.

## Free viewing

Free viewers (no active membership, once the paywall is on) get a few full films a day, trailers and free Academy lessons. The `TNGO_FREE_*` settings above change the limits without a code change; unset or malformed values keep the owner's decided defaults. Lists are separated by spaces or commas. Setting `TNGO_FREE_STRICT_COUNTRIES` to an empty value turns the every-play check off.

The human check uses the existing Turnstile site key and secret. Create the Turnstile widget in **Invisible** mode (or Managed) for `tngo.tv`; when the secret is absent on `tngo.tv` or `shop.tngo.tv`, protected requests return HTTP 503. Local/test hosts retain their bypass. In the Cloudflare dashboard keep **Network → IP Geolocation** on. The bot score is read only where the zone has Bot Management; without it the country, network and Turnstile checks still apply.

## Pre-rolls

Free viewers see one pre-roll before a full film; members never do. Studio → Pre-rolls books direct-sold sponsor spots and TNGO house spots from videos already processed in TNGO's Mux library. Sponsors under their daily cap fill the slot first, by weight; house spots fill the rest. Each spot is labelled Sponsored or From TNGO. No ad network is used.

## Sponsor reads

Creators mark each in-video sponsor read (start, end and sponsor) when they submit a video, or confirm it has none; a creator video cannot be submitted until they answer. A video shorter than `TNGO_SPONSOR_READS_LONG_MINUTES` may have `TNGO_SPONSOR_READS_SHORT_MAX` reads, a longer one `TNGO_SPONSOR_READS_LONG_MAX`, each at most `TNGO_SPONSOR_READ_MAX_SECONDS` long. TNGO's review must confirm every read is marked before clearing a video; a video with an unmarked read is sent back. Each read shows as "Sponsored" on the player timeline. Paid members can skip a read; free viewers cannot. TNGO's own pre-rolls never play for members.

## Channel credential key rotation

`TNGO_SOCIAL_TOKEN_KEK_VERSION` chooses new writes; each version reads only its matching server-only `TNGO_SOCIAL_TOKEN_KEK_V<n>` binding (1–1000). Retain older keys while their envelopes remain. The settings endpoint reports presence only, never key material; verify the channel connection before rotating writes. Rewrap uses the existing compare-and-swap persistence guard and changes no live settings automatically.

## Trigger web sign-in cutover

| Setting                  | Purpose                                                                                         | Required        | Visibility |
| ------------------------ | ----------------------------------------------------------------------------------------------- | --------------- | ---------- |
| `TRIGGER_SESSION_SECRET` | Random 32+ character secret for signed opaque sessions and encrypted server transaction storage | Yes             | Secret     |
| `TRIGGER_AUTH_STATE`     | Private Durable Object namespace bound to exported `TriggerAuthState`                           | Yes             | Binding    |
| `TRIGGER_ACCOUNT_ADMIN`  | Compatibility identity deletion service binding (see contract below)                            | Before deletion | Binding    |

The release owner must add a **new SQLite Durable Object migration** for `TriggerAuthState`
and the `TRIGGER_AUTH_STATE` binding. This branch does not modify production Wrangler or secrets.
There is no in-memory or D1 auth-state fallback. State is encrypted at rest with AES-GCM,
bound to its object identity; callbacks atomically consume their transaction. Abandoned
contact consent expires after ten minutes. Tokens remain server-side. A session lasts 30 days and
renews its 15-minute access token with the refresh token, one renewal at a time; a refused renewal
ends it, so an account the issuer has suspended or signed out stops within 15 minutes. Alarm deletion is logical storage deletion, not a claim about
Cloudflare physical backup retention. Restrict binding/namespace access to the auth service.

Use `TRIGGER_CUSTOMER_ISSUER=https://customer-auth.tervory.com`, a registered web public client
`TRIGGER_CUSTOMER_CLIENT_ID`, and mandatory `TRIGGER_CUSTOMER_ORG_ID`. Discovery must advertise
S256, same-origin HTTPS authorization/token/revocation endpoints. Register exactly
`https://tngo.tv/api/auth/callback` and `https://shop.tngo.tv/api/auth/callback` with the issuer.
The web cookie is host-only; each subdomain uses issuer SSO through its own callback, not a
shared readable domain cookie. Access tokens must be signed JWTs with this client audience;
issuer token settings need confirming before live cutover. No identity registration was performed.

Sign-up submits mandatory contact consent to the server transaction, then redirects to
Trigger. The callback verifies subject/nonce/state and writes the contact through the same
write-only vault adapter as `/api/account/vault-contact` before issuing a session. No contact
PII enters URLs, cookies, browser storage, hydration, or D1. Passwords stay at Trigger.
`/api/auth/session` returns opaque identity and expiry only. Logout disables the local session
before RFC 7009 access/refresh token revocation. A failed revocation remains visibly pending;
retry uses the retained encrypted token record. Logout does not claim to end the issuer's
SSO session on other websites.

### Explicit integration prerequisites (not accepted deployment proof)

Historical `clerk:` accounts and email-keyed organization memberships are **not auto-linked**.
Migration 0246 and the reviewed account binding plan supply opaque organization/device
memberships. Owner GET returns opaque account IDs and status only. Grant/revoke retains
last-owner, self-revoke, atomic audit and concurrent revocation protections; a new owner
subject must also be explicitly configured. Account deletion immediately revokes devices
and memberships by account ID, and calls the vault and issuer adapters with that same subject.
No empty-email membership lookup or automatic contact-to-subject linkage is permitted.

When the compatibility/scheduled deletion adapter is used, `TRIGGER_ACCOUNT_ADMIN` must implement private `POST /v1/account/delete` with
`{accountUserId: "trigger:<sub>", revokeSessions: true}` and acknowledge
`{accountUserId, deleted: true, sessionsRevoked: true}`. This describes that adapter contract,
not an assertion that the issuer implements it. Interactive deletion uses the configured
Tank HTTP contract below in preference to this binding. A missing binding, 404, or incomplete
acknowledgement never counts as deletion. A historical non-Trigger subject is refused.
No deployment or live registration is authorized by this configuration documentation.

Migration 0248 retains separate subject-bound vault/issuer/session acknowledgement timestamps
in `account_erasure_acknowledgements`. App-side disablement is not external erasure. Both the
interactive route and scheduler retry the complete vault + issuer chain, including previously
pending vault work. A legacy `clerk_deleted_at` value alone does not enable delayed purge across
the cutover. Original request/purge deadlines remain unchanged; legacy unbound identities stay
pending. Completed receipts are pseudonymized with the deletion tombstone after private cleanup.

External issuer account suspension, verification changes, and revoke-all events still need an
authenticated lifecycle/invalidation contract before acceptance. The local session store checks
its own revocation and D1 deletion tombstone on requests; it does not claim an issuer account
ban immediately invalidates an already-issued session. The owner has accepted this integration as
pending, not completed: tests enforce local revocation, signed current negative claims and refusal
of every unconfigured inbound deletion event without erasure. Existing-session issuer-only
invalidation and authenticated deletion-event acceptance still require separate release evidence.
No unverified callback, fabricated provider event or email mapping is a substitute.

Tokens require an explicit authorized party (`azp`) matching both a configured client and the audience. Explicit negative issuer assertions (banned, locked, unverified or pending) are rejected when present; their absence is not evidence of current issuer account status.

### Trigger invitation recipient review (0248)

Invitation possession and matching contact email do not establish account ownership.
The authenticated owner records the exact verified `trigger:<sub>` and an opaque
review reference; the server binds the invitation immutably in
`account_identity_bindings`. Channel invitations use **Verified Trigger account**
and **Owner review reference**. Previously sent general invitations have a
**Bind verified recipient** form with explicit review confirmation. This is an
owner-reviewed identity assertion, not an issuer directory lookup. Review the
subject through a trusted identity channel; never infer it from a matching email.
Unbound historical invitations cannot grant access. Reissue an incorrectly bound
invitation rather than change its recipient. Roles/channels come from the original
server grant, not acceptance parameters. No new issuer lookup service is assumed.
Apply journaled 0248 after 0247; retain 0247 contact-redaction and vault boundaries.

### Tank member account API (PR #53)

Provider reference: [canonical Tank PR #53](https://git.tervory.com/tervory/tervory-tank/pulls/53),
`tervory-tank/tank/trigger_accounts.py`, reported merged by the owner. This integration uses
the exact owner-supplied endpoint contract. The supplied handoff did not include the provider
commit SHA or an independently verified serving receipt; neither is inferred from the PR
number. The browser fixtures do not establish live deletion or deployed provider acceptance.

| Setting                       | Purpose                              | Required             | Visibility    |
| ----------------------------- | ------------------------------------ | -------------------- | ------------- |
| `TRIGGER_ACCOUNT_API_URL`     | Tank HTTPS origin                    | For account HTTP API | Server config |
| `TRIGGER_ACCOUNT_API_APP_KEY` | Registered brand publishable app key | For account HTTP API | Server config |

`TRIGGER_ACCOUNT_API_URL` is Tank's HTTPS origin (no path, credentials, query or fragment).
`TRIGGER_ACCOUNT_API_APP_KEY` is the brand's 8–256 character publishable app key.
Both are required for the HTTP account API; a partially configured pair fails closed.
Configure the registered app audience/org to accept the member's Trigger RS256 access token.
No shared service token substitutes for the member. The token is read only from verified
server-side session state (or a verified native bearer); it never enters a response or browser storage.
The settings readiness endpoint lists presence only.

Calls send `X-Trigger-App-Key`, `Authorization: Bearer …` and `Accept: application/json`,
omit Origin, use manual redirect handling and refuse any 3xx or Location header.
Account deletion sends only `{"confirm":"DELETE"}` with JSON content type.
A 200 deletion receipt must name the exact authenticated `trigger:<sub>` and acknowledge
vault purge/not-applicable plus identity deletion/already-deleted. Where Tank reports the
vault not applicable, TNGO's write-only vault adapter must independently acknowledge purge.
Tank 502/503 failures remain retryable without first disabling the TNGO account. Confirmed
erasure then uses the existing D1 anonymization, local access disablement and retention path;
issuer deletion and D1 completion are not reported as successful on an invalid receipt.
The existing private admin binding remains available for its existing scheduled retry contract.
No production binding, app registration or secret is changed by this PR.

`GET /api/account/sessions` returns at most 100 sanitized device sessions and an opaque account
scope. `DELETE /api/account/sessions/[id]` requires the same-origin account scope, a valid
1–64 character session ID and membership in the issuer's current list before revocation.
Tank independently enforces ownership. Only the exact confirmed ID is removed. Revoking the
current session removes its private web-session state and expires cookies. Unknown/unowned
sessions return 404; missing configuration returns 503. Account Security shows errors and
retry controls rather than inventing an empty list or successful revocation.

Deletion still requires the two-step typed DELETE confirmation. Accepted deletion clears only
that account's local browser encrypted keys/history under the same Web Lock used by Messages;
a local cleanup error is visible and never claims success. Mobile cleanup remains unchanged.
