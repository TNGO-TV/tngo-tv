# Read-only preview diagnostic v2 — no application or production change

Application stays byte-identical to `40b10055a8a1cc9ce9141de243bab1ededd66ad1`. Fixed existing preview: https://5a43d6f7-tngo-tv.zenas-capetown.workers.dev ; version `5a43d6f7-d265-4968-91b6-d4a5610cafb7`.

New immutable harness `16eddde977250c0755ea9045d0d48f1c8bbb749e` has parent `a073caacf28ff9a0f88923be207b119121552ca4`. Its entire diff against40b is ONLY the two acceptance scripts, so the hosted unchanged-application guard remains valid. Workflow/docs are a separate child commit. The proposed workflow's only change from independently reviewed5cb is the two immutable harness pin values. Manual-only, no inputs, fixed preview origin, normal certificate validation, contents:read, no secrets/deploy/database commands. Browser blocks all non-GET/HEAD/OPTIONS requests and service workers. Worker has not registered or dispatched it.

## Exact failure identified
Read hosted run38990712056/job117272289698. At POF Renegade/phone, it reported metadata0/currentSrc absent/playerAlert true/network empty. This result is a definite HARNESS FALSE POSITIVE: every40b brandPlaybackSurface renders a static-video error paragraph with role=alert, hidden by default CSS. Previous helper used querySelector existence; it could abort before asynchronous descriptor fetch completed. It did not establish native-HLS, provider or preview-origin failure.

V2 detects alert failures only when client rects exist and computed display/visibility show them. Actual MediaError still fails immediately. Explicit data-playback-error=true also fails. Hidden fallback alerts do not pass playback: the helper still requires an attached current source, HAVE_METADATA and nonzero dimensions, then actual play/advancing time/pause/seek/end checks remain unchanged.

Diagnostics now include request START, response status and failure for the descriptor; expected descriptor path; page/base origins and base path; visible URL-redacted alert text; data-playback-error; browser/media/network/codec state. No signed manifest URLs, query tokens, response bodies or credentials are logged.

Relative descriptor path emitted by the public catalogue is /api/v1/official-channel-media/{id}/playback. The actual route [itemId]/playback GET has no request-origin restriction; it preserves verified channel/publication/rights/provider gates. Normal-trust curl previously returned preview HTTP200 and Renegade descriptor kind stream_hls with stream.mux.com host. No base-tag evidence was found in the inspected Brands/CourseVideo paths. This is not browser decode proof. Cloud browser still has ERR_CERT_AUTHORITY_INVALID and was not bypassed.

## Targeted verification
Syntax and affected ESLint PASS. Six isolated readiness/error cases PASS: source-less immediate play pending; display:none/visibility:hidden alerts ignored while delayed source gains metadata and advances; unsupported source error4 fails; visible fatal alert fails; data-playback-error fails; missing source times out. Positive fixture is canvas capture stream, NOT Mux or encoded-video acceptance. See readiness-results.json. No duplicate full suite run.

The separate native-first vs existing brand library's MSE-first compatibility concern remains UNRESOLVED. V2 must obtain real hosted playback evidence before asserting40b playback correctness or recommending exact-version promotion. No application change, production switch or release workflow modification is included.
