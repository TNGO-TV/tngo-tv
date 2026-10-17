# Brands MSE-first correction — prepared for review, NOT release approval

Frozen application/source candidate: `480d9760dd73be58a94529167b27d1cecf8b698f`, branch `review/tngo-brands-mse-20261017`, parent40b10055a8a1cc9ce9141de243bab1ededd66ad1. No upload, dispatch, production switch, main mutation or media/data mutation performed by this worker.

## Grounded defect and minimal correction
Command's trusted hosted run38991149117/job117273612127 observed descriptor200, Mux manifest200, CDN200 and chunks206, then native HTTPS source with readyState0/networkState3/error4. Native HLS advertised maybe, H264 probably. This is source/codec compatibility failure after successful requests, not certificate failure or evidence that publication records are missing.

CourseVideo now accepts optional preferMse=false. Brands alone passes preferMse. On that opt-in, Hls.js/MSE is used when supported; if unsupported, native HLS remains the fallback. Without the opt-in, existing Academy native-first behavior is unchanged. Unsupported paths and fatal stream errors still show errors/retry; existing source cleanup and descriptor/rights contracts are retained. No layout, content, publication, provider configuration, accounts or Odoo changes.

## Exact changed paths
- app/academy/course-video.tsx — opt-in policy/default preservation/effect dependency.
- app/brands/brand-media.tsx — explicit opt-in only.
- tests/academy-course-video.integration.test.mjs — executed component lifecycle/policy checks with Hls test double.
- tests/brands-preview-origin.test.mjs — actual harness-origin guard execution.
- scripts/acceptance/brands-placeholder-check.mjs — corrected16edd visible-alert/readiness diagnostics, plus exact uploaded-UUID preview restriction.
- scripts/acceptance/brands-playback-readiness-check.mjs — corrected16edd fail-closed readiness/error fixtures.
- .github/workflows/release-brands-code.yml — existing CURRENT registered controller retained, split upload/preview/switch.

## Targeted verification
-41 focused tests PASS:17 CourseVideo tests (including default Academy, Brands MSE despite native maybe, native fallback, neither-supported error, fatal/retry cleanup and stale descriptor) plus24 media/channel tests.
-10 origin guard tests PASS: exact UUID/tenant acceptance, wrong version/tenant/arbitrary origin/missing or invalid UUID/missing opt-in/production masquerading as preview rejection; normal production and explicitly isolated loopback preserved.
-Type check PASS. Affected ESLint0errors,3warnings (img guidance and inherited helper expression style).
-Actual candidate Brands component + real Hls.js + generated isolated H264 HLS fixture decoded128x72 at time0.521544; currentSrc blob, native advertised maybe, object-fit contain; pause, seek, end and close/focus PASS. This is a REAL LOCAL DECODER result but NOT Mux/publication/auth proof. See component-results.json and portable reproduction script.
-Actual component variant/error fixture PASS: landscape+portrait families, alternate selection, preparing exclusion, error, close/focus/Escape.
-No duplicate full suite run. Command must run the exact reviewed source's required suite ONCE. Existing cloud Mux certificate limitation remains; it was not bypassed. Real eligible-provider playback must PASS on a newly uploaded exact-source preview before any production switch.

## Prepared release path (never executed here)
The workflow remains workflow_dispatch-only and can be selected from this review branch after independent review; existing default-branch registration remains unchanged. It retains exact checkout/ancestor/review receipt,4-worker35-minute full verification/build, dependency/header security, authenticated binding/compatibility/schema checks, validated account, fresh Boston backup/export/restore/checksum proof, public/full-site baseline, strict post-switch public/Brands/full-site checks and guarded rollback.

Step5a uploads ONLY. It validates the full returned UUID and requires Wrangler's log to contain that UUID-prefix preview at the fixed `-tngo-tv.zenas-capetown.workers.dev` host. No production deploy command runs there.

Step5b runs the REAL eligible catalogue/playback, time/pause/seek/end, responsive/gallery/navigation and Home geometry/playback acceptance against that exact preview. Explicit env opt-in plus full uploaded UUID must match its fixed host. Preview browser blocks all non-GET/HEAD/OPTIONS and service workers; normal certificate verification remains enabled. pipefail prevents a failing check from writing the success marker.

Step5c requires the success marker to equal NEW_VERSION, rechecks authenticated current version/config immediately before switch, and only then records SWITCH_ATTEMPTED and deploys that same version. A failed preview leaves production untouched. Any post-switch failure retains existing rollback guard against intervening deployments and verifies previous100% plus public/full-site acceptance. Current expected rollback version must be supplied by Command; do not reuse deleted historical IDs.

No migrations, News/analytics writes, media imports or test enquiries were added. Preview and Home screenshots/logs are retained by the existing artifact step. No secrets, signed manifest URLs, token queries or raw provider response bodies are logged by the playback diagnostics.

## Local reproduction (cloud only, fixture only)
Start the candidate's existing isolated app on127.0.0.1:5182. Copy component-check.mjs into an external temporary cloud directory with Playwright installed and create hls-policy-fixture/ beside it. Generate an isolated3-second fixture (never commit it or publish it as brand content):

```sh
ffmpeg -v error -y -f lavfi -i testsrc2=size=128x72:rate=25 -t 3 -c:v libx264 -profile:v baseline -pix_fmt yuv420p -hls_time 1 -hls_list_size 0 -f hls hls-policy-fixture/index.m3u8
node component-check.mjs
```

Catalogue, descriptor and HLS fixture GETs are intercepted only in that isolated browser context. They are not genuine public records. The production release acceptance uses actual eligible public catalogue/descriptors/provider streams instead and remains mandatory.

Controller delta after480d: exact full preview-output-line match; production switch uses persisted NEW_VERSION rather than upload-shell-local ver. Harness/controller keep the consistent TNGO_BRANDS_PREVIEW_VERSION name. App/player unchanged from480d.
