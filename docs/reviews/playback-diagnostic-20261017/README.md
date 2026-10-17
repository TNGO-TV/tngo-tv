# Read-only exact-version playback diagnostic — no promotion approval

Application remains byte-identical to `40b10055a8a1cc9ce9141de243bab1ededd66ad1`. Existing uploaded version: `5a43d6f7-d265-4968-91b6-d4a5610cafb7`; fixed preview origin: https://5a43d6f7-tngo-tv.zenas-capetown.workers.dev . Current production was reported rolled back to b3fc72f8; this worker made no production changes.

Harness pin: `a073caacf28ff9a0f88923be207b119121552ca4`. Proposed manual-only workflow `.github/workflows/brands-preview-playback.yml` has no inputs, no Cloudflare/deploy/database credentials or commands, contents:read only. It checks out that immutable harness and rejects any change outside the two acceptance scripts relative to40b. Normal certificate verification remains enabled. Preview browser contexts block all non-GET/HEAD/OPTIONS requests and service workers. This workflow is saved for independent review only; not registered or dispatched by this worker. Existing production-release workflow is unchanged.

## What the failed run establishes
Run38988180384/job117264410610 passed exact40b full verification/build and preflight, then failed required Brands playback with `NotSupportedError` at the immediate `video.play()` after DOM mount. The old log does not identify slug/view/media ID or network/media state. The loop begins with phone/POF, but that is not proof of the exact failed record.

Two distinct concerns remain:
1. The harness waited for DOM presence, not the async descriptor, native/MSE source attachment or metadata. The correction waits at most45 seconds for an attached current source, HAVE_METADATA and nonzero video dimensions. A MediaError, fatal player alert or timeout fails. Actual play/currentTime, pause, seek, representative end, all responsive/gallery/navigation checks and Home geometry/playback remain required.
2. The previously working `app/manufacturers/official-media-library.tsx` explicitly prefers Hls.js when MSE is supported and documents Chrome reporting native HLS "maybe" then rejecting it. Reused `app/academy/course-video.tsx` chooses native HLS first. Thus the failure CANNOT yet be called harness-only. No application change is included in this diagnostic candidate. If native/provider playback fails after the readiness correction, an application adapter correction may be needed; promotion of the existing version would then be inappropriate.

Diagnostics now identify slug/view/card ID/version ID and phase, browser version, readyState/networkState, hasSrc/currentSrc, media error code, native HLS/H264 capability, dimensions/time, player alert, descriptor status and provider host/status/failure. Signed manifest URLs, token queries and raw response bodies are not logged. Certificate errors are not bypassed.

## Targeted results
Readiness fixture checks PASS in cloud Chromium153.0.8010.0: delayed source waits then advances; unsupported source error4 fails; fatal player alert fails; source absence times out. An empty-video immediate play stayed pending; it did NOT reproduce the hosted NotSupportedError. The positive fixture uses a local canvas capture stream and is NOT Mux/encoded-video acceptance. Syntax and affected ESLint pass. No duplicate full suite was run.

Normal-trust curl confirmed preview HTTP200, POF catalogue3 ready videos and Renegade descriptor kind stream_hls pointing to stream.mux.com (URL/token not retained). Cloud browser preview navigation itself fails ERR_CERT_AUTHORITY_INVALID, so this worker has no genuine provider decode proof. The hosted workflow is specifically intended to obtain that evidence under normal trusted certificates before any production retry. Its PASS would not authorize a deployment; Command and independent review retain that decision.

Command reports separate IAB proof of Home Carbon Hunter time4.169s/676x1280/pause and old POF library Renegade playback. These support media availability but do not prove the new Brands player or its native-HLS branch.
