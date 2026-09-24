# Mux assessment for TNGo — 24 September 2026

Recommendation: evaluate **Mux Data first**, using the existing player and delivery providers. Pilot Mux Video on a small, rights-cleared selection after the domain/auth transition is stable. Do not make a wholesale video migration a prerequisite for finishing TNGo. This is a researched implementation recommendation; no Mux account, integration, purchase or media upload was performed.

## Fit against the actual application

TNGo already uses Cloudflare Workers, D1 and R2, with Cloudflare Stream adapters and hls.js playback. Academy playback explicitly requires the cloudflare_stream provider, private signed playback and an exact approved asset/version. Studio owns ingestion, processing and rights review; the application owns accounts, entitlements, test payments, progress and publication. Mux could replace or supplement the video service, but does not replace these product workflows.

| Need | Mux contribution | TNGo work still needed |
| --- | --- | --- |
| Detect poor playback | Data SDK metrics and diagnostics | Consent/privacy configuration, alert ownership, actionable content IDs |
| Resumable creator uploads | Direct-upload URLs and asynchronous processing | Roles, quotas, private defaults, rights review and retry/reconciliation |
| Reliable adaptive video | Managed encoding and delivery | Provider-aware asset mappings, device validation and fallback |
| Paid Academy protection | Signed playback and optional DRM | Entitlement checks, revocation, policy receipts and session/device rules |
| Captions and discovery | Automatic captions, transcripts and AI tools | Technical-term review, accessibility acceptance and publishing decisions |
| Live events | Live ingest, recordings and simulcast | Event permissions, operational rehearsal, moderation and release approval |

### 1. Playback visibility without moving media

Mux Data can instrument hls.js, exposing startup delays, rebuffering, playback failures and quality/engagement measurements. That makes it directly relevant to TNGo's existing player. Start with anonymous or pseudonymous content/session identifiers and separate public Watch, Academy and private Studio views. Do not send emails, signed media URLs or entitlement details as metadata. [hls.js integration](https://www.mux.com/docs/guides/monitor-hls-js).

Its SDK has privacy controls, including cookie behavior; disabling a cookie alone is not a complete consent or privacy design. Review collected fields and retention before enabling telemetry, and preserve the site's applicable choice mechanism. [Privacy controls](https://www.mux.com/docs/guides/ensure-data-privacy-compliance).

For operations, link a playback failure to the internal asset, provider, app release and processing job. Proposed TNGo acceptance targets: every deliberately induced playback failure is visible with the correct asset ID; no secrets or direct identifiers appear; disabling telemetry leaves playback functional. Set latency/rebuffer alert thresholds after collecting a representative baseline, rather than inventing an SLA.

### 2. Uploads, encoding and public films

Mux direct uploads allow the server to issue a scoped resumable upload destination without exposing API credentials to the browser. Processing remains asynchronous. TNGo still needs owner-scoped upload authorization, idempotent job creation, verified webhook handling and reconciliation after a missed event. [Direct uploads](https://www.mux.com/docs/guides/upload-files-directly), [webhook verification](https://www.mux.com/docs/core/verify-webhook-signatures).

Mux offers Basic, Plus and Premium video quality. Basic is a sensible cost baseline for ordinary VOD; higher tiers deserve visual evaluation on rapid shooting motion, foliage, dust, fine equipment detail and low-light footage. Do not assume a nominal resolution guarantees visible quality. Live uses Plus/Premium rather than Basic. [Quality tiers](https://www.mux.com/docs/guides/use-video-quality-levels).

Keep R2 originals and provenance until migration acceptance and the retention decision. Copy only approved source objects through time-limited ingest URLs; do not turn Drive into delivery or reimport excluded materials. Keep both providers during a pilot and preserve the original review identity. [Migration guidance](https://www.mux.com/docs/guides/migrate-from-self-managed).

### 3. Academy security and future app playback

Mux signed playback uses playback IDs and JWT authorization. The TNGo backend must first verify account, entitlement and exact approved lesson asset, then issue a short-lived token. A successful upload or Mux readiness event must never grant course access or publish an asset. Origin restrictions supplement this check; they do not replace it. [Secured playback](https://www.mux.com/docs/guides/secure-video-playback).

Mux also supports Widevine, PlayReady and FairPlay DRM. It adds licensing and device considerations; Apple configuration is required for FairPlay. DRM is relevant if course rights justify its cost, but cannot guarantee prevention of every capture method. [DRM guide](https://www.mux.com/docs/guides/protect-videos-with-drm).

Mux announced offline DRM support in May 2026. That is a future native-app opportunity, requiring license policy and device storage work; it does not make the existing PWA an offline course player automatically. [Offline DRM announcement](https://www.mux.com/docs/changelog/drm-offline-playback-support).

### 4. Live coverage, captions and editorial tooling

RTMP/SRT ingest, recording and simulcast could support competitions, product launches and instructor sessions. Low-latency HLS can reach approximately five seconds under suitable conditions; it is not a guarantee of real-time conversational interaction. Rehearse encoder disconnects, reconnects, recording recovery and third-party destination failure before an event. [SRT](https://www.mux.com/docs/guides/use-srt-to-live-stream), [latency](https://www.mux.com/docs/guides/reduce-live-stream-latency), [simulcast](https://www.mux.com/docs/guides/stream-live-to-3rd-party-platforms).

Automatic captions/transcripts could improve Academy accessibility and content discovery. Review firearm names, calibres, safety instructions and speaker attribution before release. [Caption tooling](https://www.mux.com/docs/guides/add-autogenerated-captions-and-use-transcripts).

Mux Robots offers AI workflows such as chapters and summaries. Its moderation can assist a human review queue, but sampled thumbnails cannot establish rights ownership or reliably judge every contextual detail. Treat lawful sporting/hunting footage contextually and never turn a score into automatic publication or rejection. AI enrichment is optional after essential workflows work. [Robots](https://www.mux.com/docs/guides/robots), [moderation](https://www.mux.com/docs/guides/robots-moderate).

## Costs and decision model

Current published starting rates, USD, excluding tax and TNGo application/storage/engineering costs:

| Item | Published pricing |
| --- | --- |
| Mux Basic VOD input | Free |
| Mux 1080p storage | $0.003 per stored minute/month at starting tier |
| Mux 1080p delivery | $0.001 per delivered minute after included usage, starting tier |
| Mux delivery allowance | 100,000 minutes/month |
| Mux PAYG credit | $20 monthly usage credit |
| Mux DRM | $100/month plus $0.003 per play |
| Mux custom streaming domain | $100/month; separate from the website domain |

Free accounts have a ten-video storage limit; PAYG accommodates a larger library. Resolution, quality tier, add-ons, storage age and volume affect totals. Avoid purchasing a custom streaming domain simply because TNGo is moving its website to tngo.tv. [Mux pricing](https://www.mux.com/pricing).

Mux Data independently includes 100,000 **views** monthly; opt-in additional usage starts at $0.60 per 1,000 views. A view is not a delivered video minute. Mux-hosted video includes Data. [Data pricing](https://data.mux.com/pricing).

Cloudflare Stream charges $5 per 1,000 stored minutes of capacity and $1 per 1,000 delivered minutes, with encoding included. [Stream pricing](https://developers.cloudflare.com/stream/pricing/).

Illustration, not TNGo's invoice: 1,000 stored minutes and 100,000 delivered minutes in a month would be about **$105 on Stream**, versus **$3 of Mux Basic 1080p usage before the applicable PAYG credit**: $3 storage and delivery inside the included allowance. This assumes all usage qualifies, no other usage exhausts allowances, no paid input/add-ons, and ordinary active storage. It does not compare R2-only public delivery or include a migration. The Mux credit could cover that $3; DRM or custom domains materially change the result. [Detailed pricing rules](https://www.mux.com/docs/pricing/overview).

Before choosing, measure actual stored durations, resolution mix, viewing minutes, preload behavior, live hours and current provider invoices. Include duplicate storage during migration, R2 originals, engineering and operational overhead. Basic has a minimum storage period; short-lived uploads therefore need their own model. [Cost optimization](https://www.mux.com/docs/pricing/optimizing-video-costs).

## Integration boundaries and pilot acceptance

Suggested implementation sequence (not yet implemented):

1. Public owner adds optional Data instrumentation around existing player lifecycle, cleaning up on asset changes/unmount. Central owns configuration and privacy review. Studio owns actionable diagnostics.
2. Central agrees provider-neutral asset identifiers and schema: internal asset/version, provider upload/asset/playback IDs, processing state and playback policy. Preserve Stream rows and exact rights bindings.
3. Studio adds create-upload, verified webhook and reconciliation adapters. Reject wrong-environment events and duplicate transitions; isolate API and signing keys in hosted secrets.
4. Accounts adds provider-specific signing behind the existing entitlement check. Test unpaid, revoked, expired-session, wrong-account and substituted-asset requests. Studio keeps previews private.
5. Pilot rights-cleared public/Academy samples across iOS Safari, Android Chrome and desktop browsers, slow networks, seeking, captions, expiry and recovery. Compare actual service observations and cost estimates. Mux terms contain restrictions on benchmarking; agree the scope with Mux before a formal comparative benchmark or publication.
6. Expand only after acceptance, with a per-asset rollback mapping. Delete old assets only after verified replacement, retention review and explicit retirement.

Because TNGo specializes in firearms-related editorial and education, obtain written confirmation from Mux about the intended lawful content categories before committing the library. The terms contain broad content restrictions; absence of a specific blanket firearms prohibition is not provider approval. No vendor message was sent. Review contractual processing/retention arrangements as part of onboarding. [Mux terms](https://www.mux.com/terms).

## Decision

Mux can materially help TNGo with viewing diagnostics, managed video workflows, captions and protected-course options. The best first move is a bounded Data pilot; the best second move is a small Video trial supported by real costs and content-category confirmation. It will not finish the existing policy acceptance adapters, Zoho setup, rights decisions, real-account testing or operations ownership. Those remain the immediate completion work.
