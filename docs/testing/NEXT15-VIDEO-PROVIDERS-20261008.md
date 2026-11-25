# TNGo video provider evaluation — 8 October 2026

This is an implementation and evaluation checkpoint, not a provider purchase or a geographic performance result. Existing Cloudflare Stream, R2, original Drive material and private review remain the foundation. Prioritize North America and early Asia together, plus the owner's other selected markets. No sequential Europe-first rollout is assumed.

## Original ownership requirement

TNGo retains exact source bytes in its own private R2 bucket before new Brand/Creator or Academy processing begins. The browser uploads once; the processing provider reads that independently retained object through an expiring HMAC-authenticated range endpoint. The receipt records uploader, organization, destination, immutable object identity and a SHA-256 manifest of every rehashed part. The manifest is deliberately labelled `sha256_part_manifest_v1`; it is not falsely described as one whole-file SHA-256.

R2 remains a Cloudflare-hosted storage service controlled through TNGo's account, independently accessible from the encoding asset. This is independence from the processing service's master, not a second-cloud or off-host backup. No bucket lifecycle, lock, replication destination or backup scope was changed. [R2 pricing](https://developers.cloudflare.com/r2/pricing/) currently lists standard storage at $0.015/GB-month, operations separately and no internet egress charge. Those infrastructure prices are not customer data tariffs.

Existing multipart R2/Drive intake already verifies archived parts; it is preserved. Existing Stream-only records remain playable and now appear as original-retention gaps in the owner inventory. They require recovery from genuine originals; downloading an encoded MP4 does not repair their missing original. Live-broadcast recording retention is a separate ingestion concern and has not been implemented by this upload change.

## Four candidates and practical fit

| Candidate | TNGo integration and ownership implication | Public price basis checked 8 October 2026 | State in this checkpoint |
| --- | --- | --- | --- |
| Cloudflare Stream | Keep current processing, signed playback, recovery and webhooks. Copy verified private R2 source. Stream cannot return the exact original input. | Storage capacity $5/1,000 minutes/month; delivery $1/1,000 minutes. Encoding and ingress included. | Existing adapter reused; new original-copy reservation tested with mocks. No new provider upload. |
| Mux Video | Candidate alternate encoding/delivery provider. URL input plus signed playback; preserve independent R2 source because Mux's downloadable master is not the exact uploaded file. Keep TNGo entitlements and review gates authoritative. | Base up-to-720p storage $0.0024/minute, delivery $0.0008/minute after listed free allowance; resolution and additional features change pricing. | Provider plan and a pure signed-input request adapter prepared and tested. No configured Mux account, API execution or playback test claimed. |
| Bunny Stream | Candidate cost/latency comparison. Keep R2 as original authority. Optional KeepOriginalFiles is provider storage, not the sole TNGo original. Current fetch documentation says time-limited signed URLs are unsupported; use a separately verified upload/static-auth mechanism rather than assuming the existing source URL works. | Storage from $0.01/GB; CDN from $0.005/GB. Tier, replication, traffic geography and premium encoding matter. | Typed planning contract only; authentication/ingest integration and playback validation remain pending. |
| AWS MediaConvert + S3 + CloudFront | Candidate with more explicit storage/output control and more operational work. Use IAM-authorized private S3 input: HTTP input disallows query parameters and requires public readable input, so TNGo's HMAC query endpoint is not a valid MediaConvert HTTP source. Verify a private S3 replica against the retained original before encoding. | Region, output minutes, resolution/codec and feature tier determine MediaConvert cost; S3 and CloudFront are separate. No single all-in rate inferred. | Typed planning contract only; IAM, replica transfer, encoding job, delivery signing and end-to-end tests remain pending. |

Primary references:
- [Cloudflare Stream FAQ](https://developers.cloudflare.com/stream/faq/), [Stream pricing](https://developers.cloudflare.com/stream/pricing/).
- [Mux input and originals](https://www.mux.com/docs/core/stream-video-files), [Mux master access](https://www.mux.com/docs/guides/download-for-offline-editing), [Mux signed playback](https://www.mux.com/docs/guides/secure-video-playback), [Mux asset API](https://www.mux.com/docs/api-reference/video/assets/create-asset), [Mux pricing](https://www.mux.com/pricing).
- [Bunny library original-file setting](https://docs.bunny.net/reference/videolibrarypublic_update), [Bunny HTTP ingest](https://bunny.net/docs/stream/http-api), [Bunny pricing](https://bunny.net/pricing/stream/).
- [AWS MediaConvert inputs](https://docs.aws.amazon.com/mediaconvert/latest/ug/getting-started.html), [HTTP input restrictions](https://docs.aws.amazon.com/mediaconvert/latest/ug/http-input-requirements.html), [CreateJob/idempotency](https://docs.aws.amazon.com/mediaconvert/latest/apireference/jobs.html), [MediaConvert pricing](https://aws.amazon.com/mediaconvert/pricing/).

These hosted services are not an open-source TNGo hosting stack. Open SDKs or players do not make their managed encoders/storage open source. TNGo owns its application, original-receipt contract and provider integration code and can add an independently operated encoder later without replacing templates or account permissions.

## Acceptance before activating another provider

1. Start with the same synthetic licensed test film retained in TNGo storage, including landscape, portrait, captions, audio and a long resumable sample. Do not upload existing private content for a provider experiment.
2. Prove immutable source identity, complete rehash, interrupted-upload resume, duplicate-request suppression and recovery of ambiguous acceptance. Never automatically create a second job after a timeout.
3. Prove signed private playback, anonymous/expired-token refusal, organization isolation, unchanged moderation, Academy enrollment gating and no auto-publication.
4. Measure first-frame latency, rebuffer ratio, start failures, seek/resume behavior, rendition switching and subtitle/audio behavior on desktop and mobile in North America and early Asia. Select named countries/cities and connectivity profiles before recording results; no coverage or latency claims are inferred from a CDN map.
5. Record observed provider usage and bytes alongside negotiated billing. Keep customer data tariffs unset. Vendor price units must not silently become Instructor booking deductions.
6. Verify restoration from TNGo's original after losing an encoding asset, then compare the same fixture across providers. Retain receipts and measured results on the VPS.

No regional playback result exists yet for this new strategy. No automatic multi-provider failover, cross-provider token minting, parallel encoding fanout, new API credentials, public content release or paid-provider commitment is enabled here.


## Capture continuation — 8 October 2026

The initial upload-only checkpoint above is preserved. Subsequent Media source now composes protected queued capture, immutable original custody, current-owner start/stop and outbound single-pass dispatch with the existing Cloudflare native sink. The frozen base is2942b97; the follow-on dispatch handoff and source hashes are in `HANDOFF-BROADCAST-DISPATCH-20261008.md` and `evidence/BROADCAST-DISPATCH-20261008`.

158 affected broadcast tests pass, and native dispatch has real local TLS/authentication/FFmpeg/Python/HTTP-handler/SQLite coverage. R2 and provider control APIs are explicit fixture adapters. A source EOF stops the matching owned transport; lost ready responses cannot blindly retry provider start, and a newer start claim rejects stale cleanup. Revocation retains bytes without broadening the revoked actor's provider-control authority; cleanup without current authority remains unconfirmed and requires current-owner recovery.

These local results do not establish remote provider durability, whole-event coverage or playback performance in North America, Europe or Asia. No regional runner or observation was added. Existing public vendor prices and the four-candidate evaluation above were not revised or treated as customer tariffs. The original Task15 remains open, with fixture and real-regional evidence kept distinct.
