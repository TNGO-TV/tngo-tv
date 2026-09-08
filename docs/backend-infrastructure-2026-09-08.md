# TNGO cloud backend: launch plan

Decision record, 8 September 2026. Implementation and research are separate from live activation.

The owner selected backend first, then homepage and content categories. Launch must serve South Africa and international viewers, with on-demand films and courses first and live channels next. No new hosting provider, monthly spend ceiling, 4K launch commitment or live-service activation has been selected.

## Recommended architecture

Keep the existing TNGO Cloudflare application, D1 records, R2 bindings and Stream HD delivery. Complete processing recovery and protected course playback around this foundation. Run a small, separately approved 4K/encoding trial before purchasing permanent encoding hardware or migrating the catalogue.

The proposed architecture separates five responsibilities:

| Layer | Launch role | Expansion path |
| --- | --- | --- |
| Application | Existing TNGO Site: accounts, channels, editorial approval and Academy entitlements | Continue existing app; no provider migration needed for the media trial |
| Original media | Preserve verified R2 masters; establish retention and export evidence for direct Stream uploads | Independently recoverable originals, checksums, captions, artwork and metadata |
| Processing | Existing Stream encoding plus durable job reconciliation | Benchmark rented CPU/GPU workers running FFmpeg against managed 4K encoding |
| Delivery | Existing Stream adaptive HD playback | Trial one 4K provider or object-storage/CDN package; select on measured quality and complete cost |
| Operations | Processing health, recovery heartbeat, staged release and restore procedures | Datadog operational telemetry; separately scoped playback measurements and incident alerts |

Proposed on-demand flow:

```mermaid
flowchart LR
  A[Brand or instructor upload] --> B[Private original and checksum]
  B --> C[Durable processing job]
  C --> D[Encoder]
  D --> E[Private viewing renditions]
  E --> F[Video CDN]
  F --> G[Phone, computer or TV]
  H[TNGO approval and course entitlement] --> I[Short-lived playback authorization]
  I --> G
  C --> J[Recovery and monitoring]
  D --> J
  G -. Playback measurements .-> J
```

This diagram is the target architecture, not a claim that every box is operational. Protected Academy video playback, universal independent master retention, a 4K path and playback telemetry remain unfinished.

## Servers: what to rent and where

A global launch does not require running the entire app on one large server. Keep application hosting as it is. Use separate compute for media work only when the trial establishes a benefit.

1. **Recovery scheduler:** a dedicated TNGO cloud process invokes the bounded recovery endpoint every five minutes. It needs no GPU and no media files. It must use its own service identity and credential, not another project's scheduler, secrets or jobs. The runner in this checkout uses repository-relative execution and requires no owner laptop. Its hosting location has little influence on viewer playback.
2. **Encoding trial:** use one temporary compute allocation at a time. Benchmark CPU encoding first against one GPU configuration, using the same authentic masters, quality settings and output ladder. Set a trial-duration and spending cap before allocation. Do not choose a permanent server from the GPU model name alone.
3. **Delivery:** use a video-capable CDN with appropriate audience coverage. Test actual South African and international routes. Encoding near the retained original can reduce transfer work; a nearby CDN cache is what serves most viewers once the media is cached.
4. **Live later:** add separate active and standby ingest/playout capacity after on-demand acceptance. Batch encoding must not compete with a live channel for the same scarce encoder resources.

Hetzner is a reasonable candidate for portable processing. Its published locations include Germany, Finland, the US and Singapore; it does not list a South African Cloud region. Location-specific traffic allowances and inter-region transfer charges must be included in the estimate. A European processing server can still be evaluated for a South African audience because playback delivery is a separate layer. This is an architectural inference, not a measured latency result. [Hetzner locations](https://docs.hetzner.com/cloud/general/locations/), [traffic terms](https://docs.hetzner.com/robot/general/traffic/).

## Managed delivery options to compare

| Candidate | Role in the trial | Decision criterion |
| --- | --- | --- |
| Cloudflare Stream | Existing HD baseline; automatic H.264 adaptive output from 360p to 1080p | Establish current quality, processing completion time and delivery cost before changing providers |
| bunny Stream | Managed 4K candidate; documented UHD video specification | Check selected encoding tier, enabled codecs, regional delivery rates, storage replication and private playback |
| Mux | Managed 4K on-demand candidate | Compare playback controls, integration effort, quality and total cost; do not infer live 4K from VOD support |
| Portable FFmpeg workers + object storage + CDN | Greater control over processing and rendition files | Include packaging, access control, operations, recovery and engineering cost |
| AWS MediaConvert + storage + CloudFront | Managed AWS comparator retained at the owner's request | Price the complete workflow, including outputs, storage and regional delivery |
| Google Cloud Storage + Transcoder API + Media CDN | Managed Google comparator | Evaluate the media services directly; Firebase is not the video pipeline |

Capabilities checked against current primary documentation: [Cloudflare Stream](https://developers.cloudflare.com/stream/), [bunny video specification](https://docs.bunny.net/docs/stream-best-practices), [bunny encoding configuration](https://docs.bunny.net/reference/videolibrarypublic_update), [Mux 4K](https://www.mux.com/docs/guides/stream-videos-in-4k), [AWS on-demand architecture](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/on-demand-streaming-video.html), [Google on-demand architecture](https://cloud.google.com/use-cases/video-on-demand).

Shortlist one managed 4K candidate and one portable encoding setup for the first paid trial. Keeping all providers active would duplicate costs and operating work. The initial preference is existing Stream HD plus a bunny/Mux comparison on paper, followed by one selected managed trial against a Hetzner processing trial.

## Encoding and original retention

For broadly compatible launch playback, preserve the existing H.264/AAC HD path. For a portable encoder trial, test an adaptive ladder rather than one large MP4. Candidate HD rungs are 360p, 480p, 720p and 1080p, restricted by the source dimensions. Add 1440p/2160p only for authentic sources with sufficient resolution and only after supported device testing. Preserve aspect ratio, orientation and editorial labels.

Start the trial with three real media types: fast outdoor movement, detailed product footage and an instructor speaking with fine text or diagrams. Include the actual frame rates and audio formats encountered in the catalogue. Measure:

- Source duration, resolution, frame rate, codec, bitrate and byte size.
- Encode time, maximum memory and temporary disk usage, output bytes per rung and failed jobs.
- Video/audio synchronization, readable fine detail, movement artifacts, captions and seek behavior.
- Encode cost per source hour and per completed rendition set, including failed/retried work.
- Recovery after a worker stops midway; the source must remain intact and the retry must not publish a partial output.

Define `real-time factor = encoding wall time / source duration`. A value of 0.5 means one source hour finishes in half an hour on that exact tested configuration. Size workers from measured throughput, upload volume and a queue-age target; do not equate one benchmark with unlimited simultaneous jobs.

The current code supports verified R2 archives and a direct-upload path whose archive provider is Stream. **Do not assume a generated MP4 download is the original master.** Before provider portability or 4K migration, inventory each film's original location, checksum, ownership and recoverability. For future direct uploads, decide and implement how an independently retained original is obtained without losing resumability or forcing unnecessary duplicate transfers.

MediaMTX may later route live streams, but its re-encoding documentation delegates codec conversion to tools such as FFmpeg or GStreamer. It is not a replacement for the complete adaptive encoding pipeline. [MediaMTX re-encoding](https://mediamtx.org/docs/features/remuxing-reencoding-compression).

## Latency and playback acceptance

These are proposed trial targets, not measured TNGO results or provider guarantees.

| Measurement | Initial target and test conditions |
| --- | --- |
| On-demand startup | 95th percentile first picture within 3 seconds on a stable 20 Mbps link; report mobile results separately |
| Rebuffering | Below 1% of active playing time on supported stable connections; exclude explicit pauses and initial buffering |
| Playback failure | Below 1% of valid playback attempts, with at least 100 attempts per market/device cohort before drawing conclusions |
| Adaptive quality | Survive a scripted bandwidth drop without an unrecoverable playback error, then recover quality when bandwidth returns |
| Processing recovery | Recover a missed completion notification within two successful five-minute passes when the bounded queue is not backlogged |
| Recovery process failure | Raise an operational alert when no completed pass is recorded for 15 minutes |
| Protected courses | Enrolment checked before playback authorization; unpaid, revoked and refunded access rejected; signed access expires as designed |

Test Cape Town and Johannesburg across more than one ISP/mobile network, plus initial London/European and US cohorts. Choose additional international cohorts once the audience mix is known. Separate cold-cache and warm-cache tests and record device, browser, region, access type, source resolution and selected playback quality. Synthetic probes must be complemented by real device/network tests.

For VOD, latency primarily means start/seek response and buffering. For live channels later, measure camera-to-screen delay as a separate end-to-end quantity. Shorter segments and smaller buffers can lower live delay but reduce tolerance of network variation. Do not promise subsecond live broadcasting from the VOD tests.

## Cost model

Model monthly consumption, peak demand and original storage separately. The following scenarios are illustrative, not audience forecasts or spending approvals.

`GB delivered ≈ viewing hours × average delivered Mbps × 0.45`

`Peak viewer traffic in Gbps ≈ simultaneous viewers × average delivered Mbps / 1000`

| Scenario | Monthly viewing hours | Assumed average bitrate | Approximate delivered data | Cloudflare Stream delivery illustration |
| --- | ---: | ---: | ---: | ---: |
| Early launch | 1,000 | 4 Mbps HD | 1.8 TB | $60 |
| Growing catalogue | 10,000 | 4 Mbps HD | 18 TB | $600 |
| Larger audience | 100,000 | 4 Mbps HD | 180 TB | $6,000 |
| 4K trial volume | 1,000 | 15 Mbps | 6.75 TB | Not a Stream 4K quote |

The first three delivery illustrations use Stream's published $1 per 1,000 delivered minutes. Storage is separately purchased in $5/month increments per 1,000 stored minutes. Actual delivered billing includes provider-defined delivered/buffered segments and should be reconciled against invoices. R2 master storage, application costs, monitoring, taxes and operations are additional. [Stream pricing, checked 8 September 2026](https://developers.cloudflare.com/stream/pricing/).

At 1,000 concurrent viewers and an assumed 4 Mbps each, aggregate viewer traffic is about 4 Gbps before overhead. A server with a large monthly traffic allowance is not automatically a suitable direct origin for that concurrent audience. With a CDN, cache hit ratio and the number of active renditions also affect origin load.

For alternatives, calculate: originals + all rendition storage/replicas + encoding + regional viewer delivery + origin fills + backup/export transfer + app/database + monitoring + support/operations. Bunny's headline “from” prices are not an all-regions quotation; premium encoding settings can alter cost. [Bunny pricing](https://bunny.net/pricing/stream/), [encoding tiers](https://docs.bunny.net/reference/videolibrarypublic_update).

Pending sizing inputs: expected catalogue hours, new source hours per week, source file sizes, monthly viewing hours, concurrent launch peak, market split and monthly spending ceiling. Obtain these before a purchase recommendation.

## Monitoring, security and recovery

Use Datadog for operational health and playback failures, and keep product analytics separate. The first integration should cover recovery heartbeat, job backlog/age, failed encodes, provider errors and an authenticated test playback journey. Current code adds owner-visible processing health and an authenticated machine health endpoint; it does not install Datadog or claim that alerts are active.

Datadog documents a Cloudflare managed-platform OTLP intake path. Confirm that the existing hosted Site exposes the required export controls before promising that integration. A dedicated processing server can instead be evaluated with an appropriately configured agent or collector. [Datadog managed-platform intake](https://docs.datadoghq.com/opentelemetry/setup/otlp_ingest/managed_platforms/).

The owner reported $100k credit approval. Confirm the credited TNGO account, activation/expiry dates, eligible products and post-credit budget through hosted account settings. Keep signed media URLs, credentials, private titles, email addresses and payment details out of telemetry. Start without session replay on Studio, account and payment screens. Name the incident responder and test alerts by deliberately failing a private test job.

Backups need a restore drill: recover database records and a real original into a separate TNGO test location, verify checksums and permissions, and prove playback authorization still works. No existing backup is claimed verified by this document. Target recovery-point and recovery-time commitments depend on the selected backup facilities and must be agreed before launch.

## Delivery sequence

1. Validate the recovery implementation in this checkout and review the release. It reconciles existing provider jobs only; no new encoding allocation or automatic publication.
2. After applicable release authorization, apply the new schema through the existing Sites workflow, configure the dedicated hosted recovery credential and enable a TNGO-only cloud schedule. Verify a private missed-notification case and the heartbeat alert.
3. Complete master-retention inventory, collect sizing/budget inputs and obtain comparable managed/portable trial estimates.
4. Run approved HD/4K trials and cross-region playback measurements. Select infrastructure from the results.
5. Complete protected Academy playback and purchase-to-learning acceptance with Stripe still in test mode.
6. Implement the homepage/content-category work selected by the owner, preserving official/editorial separation and approved content.
7. Add live ingest/playout, scheduling, redundancy and broadcast rehearsal as a later explicit infrastructure phase.

This plan activates no subscriptions, servers, broadcasts or production changes. The recovery runbook is `docs/media-recovery-runbook.md`.
