# Runtime settings

Required means the named feature needs the setting. Bindings are runtime resources. The owner settings check reports presence only.

| Name                                   | Purpose                                                                      | Feature                        | Requirement                 | Handling |
| -------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------ | --------------------------- | -------- |
| `ASSETS`                               | Serve static files                                                           | Site delivery                  | Required                    | Plain    |
| `AWS_ACCESS_KEY_ID`                    | Identify the signing credential                                              | SES email                      | Required                    | Secret   |
| `AWS_REGION`                           | Select the regional endpoint                                                 | SES email                      | Required                    | Plain    |
| `AWS_SECRET_ACCESS_KEY`                | Sign outbound requests                                                       | SES email                      | Required                    | Secret   |
| `AWS_SESSION_TOKEN`                    | Authenticate temporary AWS credentials                                       | SES email                      | Optional                    | Secret   |
| `BUCKET`                               | Store private objects in R2                                                  | Media and course storage       | Required                    | Plain    |
| `CLERK_PUBLISHABLE_KEY`                | Set the public client and issuer                                             | Customer sign-in               | Required, or fallback       | Plain    |
| `CLERK_SECRET_KEY`                     | Verify sessions and manage identities                                        | Customer sign-in               | Required                    | Secret   |
| `CLERK_WEBHOOK_SECRET`                 | Verify signed account lifecycle events                                       | Account deletion               | Required                    | Secret   |
| `DB`                                   | Store application records in D1                                              | Core database                  | Required                    | Plain    |
| `GOOGLE_DRIVE_OAUTH_CLIENT_ID`         | Identify the OAuth client                                                    | Drive imports                  | Required                    | Plain    |
| `GOOGLE_DRIVE_OAUTH_CLIENT_SECRET`     | Exchange OAuth authorization codes                                           | Drive imports                  | Required                    | Secret   |
| `IMAGES`                               | Transform uploaded and published images                                      | Image delivery                 | Required                    | Plain    |
| `MUX_SIGNING_KEY_ID`                   | Select the playback signing key                                              | Signed Mux playback            | Required                    | Plain    |
| `MUX_SIGNING_PRIVATE_KEY`              | Sign viewer-scoped playback tokens                                           | Signed Mux playback            | Required                    | Secret   |
| `MUX_TOKEN_ID`                         | Identify the Mux API credential                                              | Mux uploads, live and captions | Required                    | Secret   |
| `MUX_TOKEN_SECRET`                     | Authenticate the Mux API credential                                          | Mux uploads, live and captions | Required                    | Secret   |
| `MUX_WEBHOOK_SECRET`                   | Authenticate Mux webhook callbacks                                           | Mux processing status          | Required                    | Secret   |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`    | Provide the fallback public client key                                       | Customer sign-in               | Optional                    | Plain    |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`       | Render the browser verification widget at build time                         | Submissions, free viewing      | Optional                    | Plain    |
| `NOTION_TOKEN`                         | Authorize editorial source reads                                             | News import                    | Required                    | Secret   |
| `POSTHOG_PROJECT_KEY`                  | Identify the event ingestion project                                         | Product analytics              | Required                    | Plain    |
| `SES_CONFIGURATION_SET`                | Select delivery reporting configuration                                      | SES email                      | Optional                    | Plain    |
| `SES_EVENT_TOKEN`                      | Authenticate incoming delivery events                                        | Email delivery receipts        | Required                    | Secret   |
| `SES_FROM_EMAIL`                       | Identify the verified sender                                                 | SES email                      | Required                    | Plain    |
| `SES_OWNER_EMAIL`                      | Address lead notifications                                                   | Academy lead email             | Required                    | Secret   |
| `SOCIAL_DISPATCH_ENABLED`              | Enable external publishing dispatch                                          | Brand Studio dispatch          | Optional                    | Plain    |
| `STRIPE_TEST_CHECKOUT_ENABLED`         | Enable sandbox checkout                                                      | Academy checkout               | Required                    | Plain    |
| `STRIPE_TEST_PUBLISHABLE_KEY`          | Initialize the checkout client                                               | Academy checkout               | Required                    | Plain    |
| `STRIPE_TEST_SECRET_KEY`               | Authorize server-side payment requests                                       | Stripe sandbox payments        | Required                    | Secret   |
| `STRIPE_TEST_WEBHOOK_SECRET`           | Authenticate payment events                                                  | Stripe sandbox webhooks        | Required                    | Secret   |
| `TNGO_BACKUP_ENABLED`                  | Enable time-limited backup requests                                          | Owner backup                   | Required                    | Plain    |
| `TNGO_BACKUP_SHA256`                   | Check the backup credential digest                                           | Owner backup                   | Required                    | Secret   |
| `TNGO_BACKUP_UNTIL`                    | Set the backup authorization expiry                                          | Owner backup                   | Required                    | Plain    |
| `TNGO_BOOTSTRAP_OWNER_EMAIL`           | Identify the initial Studio owner                                            | Studio bootstrap               | Required                    | Secret   |
| `TNGO_BROADCAST_CAPTURE_ENABLED`       | Enable capture coordination                                                  | Broadcast capture              | Required                    | Plain    |
| `TNGO_BROADCAST_CAPTURE_OWNER_EMAIL`   | Bind capture to its owner                                                    | Broadcast capture              | Required                    | Secret   |
| `TNGO_BROADCAST_CAPTURE_TOKEN`         | Authenticate the capture worker                                              | Broadcast capture              | Required                    | Secret   |
| `TNGO_CLERK_ENABLED`                   | Enable configured Clerk identity                                             | Customer sign-in               | Required                    | Plain    |
| `TNGO_CLERK_OWNER_USER_ID`             | List comma-separated Clerk user IDs for owners                               | Studio owner access            | Required                    | Secret   |
| `TNGO_FREE_BLOCKED_ASNS`               | Add networks to the built-in datacenter block list                           | Free viewing                   | Optional                    | Plain    |
| `TNGO_FREE_COUNTRIES`                  | Replace the free-viewing country list (ISO codes)                            | Free viewing                   | Optional                    | Plain    |
| `TNGO_FREE_DAILY_DEVICE_VIDEOS`        | Full films per browser per day (default 3)                                   | Free viewing                   | Optional                    | Plain    |
| `TNGO_FREE_DAILY_IP_VIDEOS`            | Full films per network per day (default 10)                                  | Free viewing                   | Optional                    | Plain    |
| `TNGO_FREE_MIN_BOT_SCORE`              | Lowest Cloudflare bot score allowed to play free (default 30)                | Free viewing                   | Optional                    | Plain    |
| `TNGO_FREE_STRICT_COUNTRIES`           | Countries checked before every free play (default PH TH)                     | Free viewing                   | Optional                    | Plain    |
| `TNGO_GEO_CURRENCY_ENABLED`            | Select visitor currency by geography                                         | Commerce pricing               | Optional                    | Plain    |
| `TNGO_PREROLL_MAX_SECONDS`             | Longest pre-roll that may be booked (default 30)                             | Pre-rolls                      | Optional                    | Plain    |
| `TNGO_PREROLL_SKIP_AFTER_SECONDS`      | Seconds before a free viewer may skip a pre-roll (default 5)                 | Pre-rolls                      | Optional                    | Plain    |
| `TNGO_SPONSOR_READ_MAX_SECONDS`        | Longest in-video sponsor read, in seconds (default 60)                       | Sponsor reads                  | Optional                    | Plain    |
| `TNGO_SPONSOR_READS_LONG_MAX`          | Sponsor reads allowed in a long video (default 2)                            | Sponsor reads                  | Optional                    | Plain    |
| `TNGO_SPONSOR_READS_LONG_MINUTES`      | Minutes from which a video counts as long (default 20)                       | Sponsor reads                  | Optional                    | Plain    |
| `TNGO_SPONSOR_READS_SHORT_MAX`         | Sponsor reads allowed in a shorter video (default 1)                         | Sponsor reads                  | Optional                    | Plain    |
| `TNGO_MEDIA_RECOVERY_TOKEN`            | Authenticate recovery jobs                                                   | Media recovery                 | Required                    | Secret   |
| `TNGO_MEDIA_SOURCE_SIGNING_SECRET`     | Sign time-limited source URLs                                                | Media ingestion and playback   | Required                    | Secret   |
| `TNGO_SOCIAL_TOKEN_KEK_V1`             | Encrypt stored provider credentials                                          | Channel and Drive connections  | Required                    | Secret   |
| `TNGO_STRIPE_ADAPTIVE_PRICING_ENABLED` | Override the geographic pricing default                                      | Stripe adaptive pricing        | Optional                    | Plain    |
| `TURNSTILE_SECRET_KEY`                 | Verify submission tokens with Siteverify                                     | Submissions, free viewing      | Optional                    | Secret   |
| `YOUTUBE_OAUTH_CLIENT_ID`              | Identify the OAuth client                                                    | YouTube connection             | Required                    | Plain    |
| `YOUTUBE_OAUTH_CLIENT_SECRET`          | Exchange OAuth authorization codes                                           | YouTube connection             | Required                    | Secret   |
| `TNGO_EMBED_CLIENTS`                   | Channel IDs and approved embedding origins indexed by publishable client key | Official channel embeds        | Required for embeds         | Plain    |
| `TNGO_ZINZAN_ENABLED`                  | Enable external embed product timelines for configured stores                | Official channel embeds        | Optional                    | Plain    |
| `ZINZAN_TIMELINE_URL`                  | HTTPS base URL for external embed product timelines                          | Official channel embeds        | Required for embed shopping | Plain    |
| `ZINZAN_OPEN_TO_ALL_CHANNELS`          | Offer Zin.Zan beyond the founding brands                                     | Zin.Zan in Brand Studio        | Optional                    | Plain    |
| `ZINZAN_SHOPPER_ORIGIN`                | HTTPS origin for authorized film shopping requests                           | Zin.Zan member player          | Required for shopping       | Plain    |
| `ZINZAN_TANK_URL`                      | Address Tank's Zin.Zan service doors (HTTPS origin)                          | Zin.Zan channel link           | Required                    | Plain    |
| `ZINZAN_TNGO_SERVICE_TOKEN`            | Authenticate Brand Studio to Tank's service doors                            | Zin.Zan channel link           | Required                    | Secret   |

Each Clerk user ID in `TNGO_CLERK_OWNER_USER_ID` also needs an active owner membership in `org_tngo`.

Invitation dispatch uses the AWS credential, region, sender and optional configuration-set rows above. SES_EVENT_TOKEN authenticates bounce and complaint notifications. The owner can pass `batchSize` (1–25, default 1) and `perSecond` (0.1–100, default 1) on POST /api/studio/invitations/dispatch. SES can impose a lower rate. Stop between batches and resume against the same queue. A failed or unacknowledged delivery is retained for review.

## Membership payment methods

In Stripe Billing Portal settings, configure the default portal for payment-method updates only. Disable subscription changes, cancellations, invoice history and customer profile changes there. Use the Stripe-hosted billing domain and set the return URL to `https://tngo.tv/account/billing`. Configure the test account for the current application and repeat this configuration only for a separately authorized live launch.

## Free viewing

Free viewers (no active membership, once the paywall is on) get a few full films a day, trailers and free Academy lessons. The `TNGO_FREE_*` settings above change the limits without a code change; unset or malformed values keep the owner's decided defaults. Lists are separated by spaces or commas. Setting `TNGO_FREE_STRICT_COUNTRIES` to an empty value turns the every-play check off.

The human check uses the existing Turnstile site key and secret. Create the Turnstile widget in **Invisible** mode (or Managed) for `tngo.tv`; when the secret is absent the check is skipped. In the Cloudflare dashboard keep **Network → IP Geolocation** on. The bot score is read only where the zone has Bot Management; without it the country, network and Turnstile checks still apply.

## Pre-rolls

Free viewers see one pre-roll before a full film; members never do. Studio → Pre-rolls books direct-sold sponsor spots and TNGO house spots from videos already processed in TNGO's Mux library. Sponsors under their daily cap fill the slot first, by weight; house spots fill the rest. Each spot is labelled Sponsored or From TNGO. No ad network is used.

## Sponsor reads

Creators mark each in-video sponsor read (start, end and sponsor) when they submit a video, or confirm it has none; a creator video cannot be submitted until they answer. A video shorter than `TNGO_SPONSOR_READS_LONG_MINUTES` may have `TNGO_SPONSOR_READS_SHORT_MAX` reads, a longer one `TNGO_SPONSOR_READS_LONG_MAX`, each at most `TNGO_SPONSOR_READ_MAX_SECONDS` long. TNGO's review must confirm every read is marked before clearing a video; a video with an unmarked read is sent back. Each read shows as "Sponsored" on the player timeline. Paid members can skip a read; free viewers cannot. TNGO's own pre-rolls never play for members.
