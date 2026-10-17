# Independent scoped review — final Brands MSE candidate

Exact source/controller candidate: 53aa7912119b8838a55f15f422f7dfc1ca59f2ef.
Application/player identical to independently checked 480d9760dd73be58a94529167b27d1cecf8b698f.
Disposition: scoped application and release-mechanism PASS, conditional on all hosted gates. No streamed-provider playback, deployment completion, or broader Home/Academy/POF design acceptance claimed.

Reviewed full 40b10055a8a1cc9ce9141de243bab1ededd66ad1...480d delta and complete 480d...53aa final delta. Final delta changes only two workflow lines plus documentation/evidence: persisted NEW_VERSION replaces shell-local ver in production deploy; preview output requires an exact full line. No final application/test/harness changes.

Independent focused execution on managed-cloud GitHub-exported snapshot, with changed blobs SHA-validated:
- node --test tests/academy-course-video.integration.test.mjs tests/brands-preview-origin.test.mjs: 27 PASS, zero failures/skips.
- Full project tsc --noEmit --incremental false: exit0.
- Affected ESLint: exit0, zero errors, three warnings.
- Six visible/hidden alert, delayed-source, media-error and bounded-timeout fixtures independently passed for the unchanged helper in preceding diagnostic review.
- Final shell guard fixture: matching preview success marker permits exact NEW_VERSION@100%; mismatched marker exits before simulated switch. Exact-line grep accepts expected line and rejects prefixed/suffixed spoof strings. No provider commands executed in fixtures.

Application scope:
Brands alone passes preferMse. CourseVideo defaults preferMse=false, preserving Academy behavior. Brands uses Hls.js/MSE when supported and native HLS fallback only when MSE unsupported. Tests cover cleanup/retry, fatal errors, neither-supported error, stale descriptor, no Brands resume writes, and default Academy. Existing public catalogue/publication/rights/provider contracts and Home sizing fix unchanged. Owner's local generated-H264 decoder evidence is supplemental, not reviewer-observed hosted Mux proof.

Controller/harness review:
- Manual dispatch; exact source_sha checkout asserted, ancestor guard/review receipt retained. Command must dispatch workflow selected from review/tngo-brands-mse-20261017 at this reviewed revision and supply source_sha=53aa7912119b8838a55f15f422f7dfc1ca59f2ef, rather than an older registered controller.
- Full 4-worker/2100000ms suite/build, account/config/schema/security, baseline, verified fresh backup and checksum/restore gates retained before upload.
- Upload uses set -euo pipefail, validates full UUID and exact "Version Preview URL: https://<UUID-prefix>-tngo-tv.zenas-capetown.workers.dev" output line, then persists NEW_VERSION/PREVIEW_ORIGIN.
- Actual preview check receives TNGO_BRANDS_REVIEWED_PREVIEW=1 and TNGO_BRANDS_PREVIEW_VERSION=NEW_VERSION; harness requires full UUID and matching fixed tenant/prefix origin. Wrong tenant/version/invalid UUID tests fail closed.
- Preview browser blocks non-GET/HEAD/OPTIONS and service workers, normal certificate validation retained. Required catalogue bindings/versions, responsive geometry/navigation, actual advancing decode/pause/seek/end and Home playback remain assertions. Hidden error labels are ignored; visible errors, media errors and timeout still fail.
- pipefail prevents failed preview from writing PREVIEW_PLAYBACK_PASSED. Later switch requires marker equality with NEW_VERSION and fresh authenticated expected-current-version/config check. It deploys persisted NEW_VERSION, closing the 480d shell-local-variable defect.
- Post-live strict checks and guarded rollback remain. Command must freshly select the actual current rollback version; deleted historical c55 is unavailable.
- Diagnostics omit signed URLs/token queries/raw response bodies; only safe media state, host/status and sanitized failure/alert detail are logged.

Remaining mandatory evidence: actual hosted exact uploaded preview playback PASS before production switch, full hosted verify/build/backup/config/schema PASS and strict post-live PASS afterward. Native-path failure on prior40b is not waived. Broad design disputes remain separate and unresolved; no approval inferred from this repair.

Reviewer made no application fixes, main/implementation branch mutation, dispatch, upload, deployment or production writes. This receipt is a single docs-only addition on a separate review branch based at exact53aa. Deployment push triggers remain unchanged and do not match review/**.
