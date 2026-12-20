# Runtime settings

Required means the named feature needs the setting. Bindings are runtime resources. The owner settings check reports presence only.

| Name                                   | Purpose                                                                          | Feature                        | Requirement                       | Handling |
| -------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------ | --------------------------------- | -------- |
| `ASSETS`                               | Serve static files                                                               | Site delivery                  | Required                          | Plain    |
| `BRAND_PACK_SIGNING_SECRET`            | Sign time-limited upload tokens for Brand Onboarding Packs                       | Brand Onboarding Packs         | Optional                          | Secret   |
| `BUCKET`                               | Store private objects in R2                                                      | Media and course storage       | Required                          | Plain    |
| `CLERK_PUBLISHABLE_KEY`                | Set the public client and issuer                                                 | Customer sign-in               | Required, or fallback             | Plain    |
| `CLERK_SECRET_KEY`                     | Verify sessions and manage identities                                            | Customer sign-in               | Required                          | Secret   |
| `CLERK_WEBHOOK_SECRET`                 | Verify signed account lifecycle events                                           | Account deletion               | Required                          | Secret   |
| `DB`                                   | Store application records in D1                                                  | Core database                  | Required                          | Plain    |
| `E2EE_RELAY`                           | Volatile recipient relay; never persist payloads in DO SQL/KV                    | Opt-in encrypted messaging     | Required for feature              | Plain    |
| `EMAIL`                                | Send email from no-reply@tngo.tv (Cloudflare Email Sending binding)              | Invitations, welcome, leads    | Required                          | Plain    |
| `IMAGES`                               | Transform uploaded and published images                                          | Image delivery                 | Required                          | Plain    |
| `MUX_SIGNING_KEY_ID`                   | Select the playback signing key                                                  | Signed Mux playback            | Required                          | Plain    |
| `MUX_SIGNING_PRIVATE_KEY`              | Sign viewer-scoped playback tokens                                               | Signed Mux playback            | Required                          | Secret   |
| `MUX_TOKEN_ID`                         | Identify the Mux API credential                                                  | Mux uploads, live and captions | Required                          | Secret   |
| `MUX_TOKEN_SECRET`                     | Authenticate the Mux API credential                                              | Mux uploads, live and captions | Required                          | Secret   |
| `MUX_WEBHOOK_SECRET`                   | Authenticate Mux webhook callbacks                                               | Mux processing status          | Required                          | Secret   |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`    | Provide the fallback public client key                                           | Customer sign-in               | Optional                          | Plain    |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`       | Render the browser verification widget at build time                             | Submissions, free viewing      | Optional                          | Plain    |
| `POSTHOG_PROJECT_KEY`                  | Identify the event ingestion project                                             | Product analytics              | Required                          | Plain    |
| `SHOP_2A_API_KEY`                      | Authenticate the dedicated 2A store payment gateway                              | Store 2A checkout              | Optional                          | Secret   |
| `SHOP_2A_PAYMENT_PROVIDER`             | Select the dedicated 2A store payment gateway (authorize_net, nmi, fortis)       | Store 2A checkout              | Optional                          | Plain    |
| `SOCIAL_DISPATCH_ENABLED`              | Enable external publishing dispatch                                              | Brand Studio dispatch          | Optional                          | Plain    |
| `STRIPE_TEST_CHECKOUT_ENABLED`         | Enable sandbox checkout                                                          | Academy checkout               | Required                          | Plain    |
| `STRIPE_TEST_PUBLISHABLE_KEY`          | Initialize the checkout client                                                   | Academy checkout               | Required                          | Plain    |
| `STRIPE_TEST_SECRET_KEY`               | Authorize server-side payment requests                                           | Stripe sandbox payments        | Required                          | Secret   |
| `STRIPE_TEST_WEBHOOK_SECRET`           | Authenticate payment events                                                      | Stripe sandbox webhooks        | Required                          | Secret   |
| `TNGO_BACKUP_ENABLED`                  | Enable time-limited backup requests                                              | Owner backup                   | Required                          | Plain    |
| `TNGO_BACKUP_SHA256`                   | Check the backup credential digest                                               | Owner backup                   | Required                          | Secret   |
| `TNGO_BACKUP_UNTIL`                    | Set the backup authorization expiry                                              | Owner backup                   | Required                          | Plain    |
| `TNGO_BOOTSTRAP_OWNER_ACCOUNT_ID`      | Exact verified account subject allowed to initialize an empty Studio             | Studio bootstrap               | Required for first initialization | Variable |
| `TNGO_BOOTSTRAP_OWNER_EMAIL`           | Recipient for Academy lead notifications (never authorizes ownership)            | Studio bootstrap               | Required                          | Secret   |
| `TNGO_CLERK_ENABLED`                   | Enable configured Clerk identity                                                 | Customer sign-in               | Required                          | Plain    |
| `TNGO_CLERK_OWNER_USER_ID`             | List comma-separated Clerk user IDs for owners                                   | Studio owner access            | Required                          | Secret   |
| `TNGO_E2EE_ENABLED`                    | Enable encrypted messaging only when true and relay binding exists; defaults off | Opt-in encrypted messaging     | Optional                          | Plain    |
| `TNGO_FREE_BLOCKED_ASNS`               | Add networks to the built-in datacenter block list                               | Free viewing                   | Optional                          | Plain    |
| `TNGO_FREE_COUNTRIES`                  | Replace the free-viewing country list (ISO codes)                                | Free viewing                   | Optional                          | Plain    |
| `TNGO_FREE_DAILY_DEVICE_VIDEOS`        | Full films per browser per day (default 3)                                       | Free viewing                   | Optional                          | Plain    |
| `TNGO_FREE_DAILY_IP_VIDEOS`            | Full films per network per day (default 10)                                      | Free viewing                   | Optional                          | Plain    |
| `TNGO_FREE_MIN_BOT_SCORE`              | Lowest Cloudflare bot score allowed to play free (default 30)                    | Free viewing                   | Optional                          | Plain    |
| `TNGO_FREE_STRICT_COUNTRIES`           | Countries checked before every free play (default PH TH)                         | Free viewing                   | Optional                          | Plain    |
| `TNGO_GEO_CURRENCY_ENABLED`            | Select visitor currency by geography                                             | Commerce pricing               | Optional                          | Plain    |
| `TNGO_PREROLL_MAX_SECONDS`             | Longest pre-roll that may be booked (default 30)                                 | Pre-rolls                      | Optional                          | Plain    |
| `TNGO_PREROLL_SKIP_AFTER_SECONDS`      | Seconds before a free viewer may skip a pre-roll (default 5)                     | Pre-rolls                      | Optional                          | Plain    |
| `TNGO_SPONSOR_READ_MAX_SECONDS`        | Longest in-video sponsor read, in seconds (default 60)                           | Sponsor reads                  | Optional                          | Plain    |
| `TNGO_SPONSOR_READS_LONG_MAX`          | Sponsor reads allowed in a long video (default 2)                                | Sponsor reads                  | Optional                          | Plain    |
| `TNGO_SPONSOR_READS_LONG_MINUTES`      | Minutes from which a video counts as long (default 20)                           | Sponsor reads                  | Optional                          | Plain    |
| `TNGO_SPONSOR_READS_SHORT_MAX`         | Sponsor reads allowed in a shorter video (default 1)                             | Sponsor reads                  | Optional                          | Plain    |
| `TNGO_MEDIA_RECOVERY_TOKEN`            | Authenticate recovery jobs                                                       | Media recovery                 | Required                          | Secret   |
| `TNGO_MEDIA_SOURCE_SIGNING_SECRET`     | Sign time-limited source URLs                                                    | Media ingestion and playback   | Required                          | Secret   |
| `TNGO_SOCIAL_TOKEN_KEK_V1`             | Encrypt stored provider credentials                                              | Channel and Drive connections  | Required                          | Secret   |
| `TNGO_SOCIAL_TOKEN_KEK_VERSION`        | Select the current envelope write key version (1–1000, default 1)                | Channel and Drive connections  | Optional                          | Plain    |
| `TNGO_STRIPE_ADAPTIVE_PRICING_ENABLED` | Override the geographic pricing default                                          | Stripe adaptive pricing        | Optional                          | Plain    |
| `TNGO_DIRECTOR_OPLI`                   | Trusted offline tenant-session service binding; absent by default                | Studio Director                | Optional                          | Binding  |
| `TNGO_STUDIO_DIRECTOR_ENABLED`         | Show the owner-only Director view only when true; defaults off                   | Studio Director                | Optional                          | Plain    |
| `TNGO_PUBLIC_INDEXING_ENABLED`         | Allow public indexing only when exactly true; default off                        | Public search indexing         | Optional                          | Plain    |
| `TURNSTILE_SECRET_KEY`                 | Verify submission tokens with Siteverify                                         | Submissions, free viewing      | Optional                          | Secret   |
| `YOUTUBE_OAUTH_CLIENT_ID`              | Identify the OAuth client                                                        | YouTube connection             | Required                          | Plain    |
| `YOUTUBE_OAUTH_CLIENT_SECRET`          | Exchange OAuth authorization codes                                               | YouTube connection             | Required                          | Secret   |
| `TNGO_EMBED_CLIENTS`                   | Channel IDs and approved embedding origins indexed by publishable client key     | Official channel embeds        | Required for embeds               | Plain    |
| `TNGO_ZINZAN_ENABLED`                  | Enable external embed product timelines for configured stores                    | Official channel embeds        | Optional                          | Plain    |
| `ZINZAN_TIMELINE_URL`                  | HTTPS base URL for external embed product timelines                              | Official channel embeds        | Required for embed shopping       | Plain    |
| `ZINZAN_OPEN_TO_ALL_CHANNELS`          | Offer Zin.Zan beyond the founding brands                                         | Zin.Zan in Brand Studio        | Optional                          | Plain    |
| `ZINZAN_SHOPPER_ORIGIN`                | HTTPS origin for authorized film shopping requests                               | Zin.Zan member player          | Required for shopping             | Plain    |
| `ZINZAN_TANK_URL`                      | Address Tank's Zin.Zan service doors (HTTPS origin)                              | Zin.Zan channel link           | Required                          | Plain    |
| `ZINZAN_TNGO_SERVICE_TOKEN`            | Authenticate Brand Studio to Tank's service doors                                | Zin.Zan channel link           | Required                          | Secret   |
| `TNGO_VAULT_URL`                       | HTTPS base URL for the offsite 3-executive contact vault (write-only/purge)      | Executive contact vault        | Optional                          | Plain    |
| `TNGO_VAULT_INGEST_TOKEN`              | Write-only/purge bearer token for the offsite 3-executive contact vault          | Executive contact vault        | Optional                          | Secret   |
| `TRIGGER_CUSTOMER_ISSUER`              | HTTPS OIDC issuer for Tervory Trigger Customer Sign-In                           | Trigger customer sign-in       | Optional                          | Plain    |
| `TRIGGER_CUSTOMER_CLIENT_ID`           | Public OIDC web client ID for Trigger Customer Sign-In                           | Trigger customer sign-in       | Optional                          | Plain    |
| `TRIGGER_CUSTOMER_MOBILE_CLIENT_ID`    | Public OIDC native mobile PKCE client ID for Trigger Customer Sign-In            | Trigger customer sign-in       | Optional                          | Plain    |
| `TRIGGER_CUSTOMER_ORG_ID`              | Optional native organization ID pin for Trigger Customer Sign-In                 | Trigger customer sign-in       | Optional                          | Plain    |
| `TRIGGER_OWNER_SUBJECTS`               | Comma-separated native Trigger subject IDs granted Studio owner access           | Trigger customer sign-in       | Optional                          | Secret   |

Each Clerk user ID in `TNGO_CLERK_OWNER_USER_ID` also needs an active owner membership in `org_tngo`.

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
