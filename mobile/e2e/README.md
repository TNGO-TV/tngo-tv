# Device-lab release preparation

These are unexecuted Maestro flows, offline provider plans and local checks, not
physical-device acceptance or store approval. No build, credentials, device catalog
snapshot or isolated mobile fixture service was supplied. Nothing here uploads,
submits, signs, deletes an account or certifies a device/model matrix.

## Android emulator run

The "TNGO app journeys" workflow (started by hand) builds the website and the app, starts
`local-service.mjs` with synthetic records on the runner, and runs flows 01, 03 and 05 on an
emulator, then 05 again with every answer 1.5 seconds late, then 5,000 random taps. The emulator's DNS knows only
`tngo.tv`, as the runner itself, so nothing reaches the live site. Pictures and logs are kept as the
`app-journeys-public` artifact. A second build in the same run is signed in as a made-up member and
runs flows 06 and 07 against `chat-service.mjs` (`app-journeys-chat`). Flow 08 runs signed out.
The films come from `fixtures/film`, served by the runner as `stream.mux.com`. Flows 02 and 04 are
not part of it.

## Maestro prerequisites and evidence

Run only on an authorized isolated service with a disposable signed-in fixture
account. The production mobile configuration is not a suitable fixture target.
The flag below acknowledges provisioning; it does not redirect or isolate the app.
Network isolation must be established outside Maestro before execution.

```sh
maestro test -e ISOLATED_FIXTURE=true mobile/e2e/maestro/03-events-offline-and-theme.yaml
maestro test -e ISOLATED_FIXTURE=true mobile/e2e/maestro/04-account-deletion-and-compliance.yaml
```

Provision the generic event in `fixtures/event.json` in the current UTC month,
with a clean event cache. No event is created by these flows. Flow 03 selects
Light/Dark/System, captures Events screenshots, verifies System preference after
restart, saves a public copy, restarts offline, and removes it from My Events.
Removal is an unsave, not a promise that all cached event data is erased. Android
only: Maestro airplane mode is a no-op on iOS/web. It is restored by the completion
hook. Verify Wi-Fi is also disconnected on the actual device; the offline label
must appear or the flow fails. Review screenshots for daylight legibility, large
text and actual OS Light/Dark changes manually; visibility assertions do not
measure contrast. `setAirplaneMode` can disrupt remote device access; obtain the
provider's supported network-control procedure before a hosted run.

Flow 04 requires a signed-in Trigger Customer Sign-In account on the installed build.
The production issuer is `https://customer-auth.tervory.com`, native PKCE client
`404840740061972995`, and redirect `tv.tngo.app://auth/callback`. Missing capability fails instead of skipping. It checks policy labels,
opens the confirmation modal, checks disabled empty/incorrect text, cancels,
reopens, types DELETE to check enabled state, and cancels again. It never presses
Permanently delete account. Policy URLs are checked against source in tests;
opening external policies and end-to-end server deletion require separately
authorized evidence. Policy labels alone do not verify browser handoff or content.
All four flows require the isolation acknowledgment; the smoke flow preserves
the pre-provisioned signed-in state. The existing messaging flow now uses the actual accessible Messages label instead
of an absent optional `open-messages` ID. No device success is inferred from YAML
parsing; validate with the installed Maestro CLI/device before approval.

## Offline provider planners

Both shell entry points require `--dry-run` and accept no execute option. They
validate local archive shape, arguments and explicitly selected catalog rows,
then print a plan. They never read provider credentials or call provider CLIs.
Catalogs must be owner-supplied exports; there is no fabricated device default.
Catalog snapshots do not establish current availability, regional quota or billing.

```sh
scripts/security/run-firebase-test-lab.sh --dry-run \
  --app /approved/release.aab --project PROJECT_ID \
  --catalog /approved/firebase-models.json --framework robo \
  --device MODEL_ID:36
scripts/security/run-aws-device-farm.sh --dry-run --platform ios \
  --app /approved/device.ipa --tests /approved/appium-node-tests.zip \
  --project PROJECT_ARN --catalog /approved/aws-devices.json \
  --device DEVICE_ARN --framework appium
```

The Firebase catalog shape is `gcloud firebase test android models list
--format=json`; physical model IDs and supported API versions are checked as
explicit pairs. Android 12/12L/13/14/15/16 map to 31/32/33/34/35/36. Select available
Pixel, Samsung Galaxy and Motorola pairs from the catalog and document every gap;
no provider promises every brand × OS combination. Firebase accepts APK/AAB and
Robo or compiled instrumentation APKs. Maestro YAML is not a native Firebase test
type. Robo is UI exploration, not execution of these assertion flows. This task
does not run it. Firebase is deprecated with shutdown announced for 30 September
2027; recheck migration guidance before authorizing use.

AWS uses `aws devicefarm list-devices --region us-west-2` JSON, APK for Android,
and physical-device IPA for iOS. The planner supports Appium Node test ZIPs only;
ZIP shape validation does not validate Appium dependencies. Signing/provisioning,
upload polling, test-spec/package validation and exact device-pool creation remain
release-owner steps after separate authorization. AWS documents Android Maestro
through a custom Appium Node environment with driver APKs and a custom test spec;
that adapter is not implemented here. Physical iOS Maestro is not supported by
that documented workflow; use Appium or XCTest with the corresponding package.
Built-in fuzz is excluded. No upload URL, artifact ARN or successful run is invented.

## Android archive checks

```sh
scripts/security/verify-android-binary.sh /approved/release.apk
BUNDLETOOL_JAR=/approved/bundletool.jar \
  scripts/security/verify-android-binary.sh /approved/release.aab
```

Requires Python 3, Android SDK `aapt2` and `zipalign` supporting `-P 16`, and GNU
`readelf`. AAB additionally requires Java and a locally verified bundletool JAR.
Tool paths can be supplied as `AAPT2`, `ZIPALIGN`, `READELF`. No download or signing
occurs in the verifier. It reads all archive members, inspects every `.so`, and
checks every AAB module manifest. Missing tools or malformed input fail closed.
APK checks use `aapt2 dump xmltree` and `zipalign -c -P 16 4`. AAB protobuf manifests
use bundletool, not aapt2. AAB packaging configuration cannot establish delivered
APK ZIP alignment: verify each generated delivery APK separately and retain its
source-bundle mapping. Signatures and actual 16 KB-device runtime are separate gates.

Default minimum target SDK is **36**, reflecting new phone-app/update submission
requirements effective 31 August 2026. `--min-target-sdk 35` is an explicit historical
baseline, not current submission readiness. Every native LOAD alignment must be a
power of two at least `0x4000` with congruent offsets/addresses. Larger alignments
are valid. All architectures are checked as a project rule. Explicit manifest
`debuggable=false` and `usesCleartextTraffic=false` are stricter than relying on
Android defaults. The four forbidden permissions in the brief are rejected.
Pattern checks cover decompressed members, DEX/JS/Hermes assets and UTF-16-like
strings without logging matched values. They cannot prove zero secrets: obfuscation,
encoding and unknown formats need separate review. Public OIDC client IDs are not server secrets. No signing or comprehensive security certification is implied.

## Passive checks and synthetic load

`scripts/security/owasp-zap-api-scan.sh` retains the requested filename only. It
runs deterministic local JSON checks for CSP, HSTS, CORS, cookie attributes,
expected statuses and exact fixture data. No ZAP, crawler, attack payload, live
request or vulnerability probe is included. Additional response fields fail the
synthetic contract; that is not proof of zero PII in a live service. The fixture's
headers are expectations, not captured production evidence.

`scripts/load/run-synthetic-scale.mjs --dry-run` describes the local benchmark;
`--smoke` runs five VUs and `--stress` peaks at 2,000 across five scenarios. The runner
creates a loopback-only fixed-response server, supplies a per-run identity nonce,
and gives k6 a minimal environment without credentials/proxies. There is no app or
provider forwarding. URLs, redirects, credentials and old `BASE_URL` / `MAX_VUS`
overrides are rejected. Global and per-scenario thresholds require p95 <800 ms,
p99 <1500 ms and errors <0.1%; checks must exceed 99.9%. The capability fixture expects anonymous
401 and no private fields; it does not exercise encryption or authenticated APIs.
Public Browse retains both `/` and `/brands`. Events uses the real web route `/calendar`, not the unavailable `/events` route.
Results describe synthetic harness overhead only, never production capacity.

## Official references checked 20 December 2026

- [Google Play target API policy](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en)
- [Android 16 KB guidance](https://developer.android.com/guide/practices/page-sizes): current page gives 1 February 2027 for the update restriction; do not repeat the brief's unsourced 2026 date. Runtime checks remain required regardless of deadline.
- [Firebase supported inputs/types](https://docs.cloud.google.com/sdk/gcloud/reference/firebase/test/android/run)
- [Firebase device catalog](https://firebase.google.com/docs/test-lab/android/available-testing-devices)
- [Firebase migration FAQ](https://firebase.google.com/docs/test-lab/migrate-faq)
- [AWS formats and region](https://docs.aws.amazon.com/devicefarm/latest/developerguide/getting-started.html)
- [AWS frameworks](https://docs.aws.amazon.com/devicefarm/latest/developerguide/test-types.html)
- [AWS Android Maestro procedure and iOS limitation](https://aws.amazon.com/blogs/devops/run-maestro-tests-on-real-android-devices-using-aws-device-farm/)
- [Maestro airplane mode](https://docs.maestro.dev/reference/commands-available/setairplanemode)
- [Maestro selectors](https://docs.maestro.dev/reference/commands-available/assertvisible)
- [Apple account deletion](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion)
- [Google account deletion](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en)

## Local evidence from this change

On 20 December 2026, Node v24.19.0 passed all 11 focused release-security tests.
They cover YAML command structure and guards, shell/JS parsing, passive fixture
failures, provider argument/catalog validation, APK/AAB parser failure cases,
secret redaction, and real `readelf` output from explicitly synthetic ELF fixtures.
Mock aapt2/bundletool/zipalign results are test doubles only, not release evidence.

Grafana k6 v2.4.0 (official release archive SHA-256
`5a5ecf23529ccf93135bc7e5b0c1cd5126ecf5f2672e22eed1556a0ab74abb87`)
ran `run-synthetic-scale.mjs --smoke` on the disposable loopback server: five VUs,
32 iterations, 37 requests including the identity check, 72/72 assertions, zero
HTTP errors, global p95 3.16 ms. All global and per-scenario thresholds passed,
including the existing p99 <1500 ms limit. No 2,000-VU run or production-capacity
measurement was performed.

## Chat journey on an emulator

Flow 06 sends a message from the app and reads the answer. `chat-service.mjs` runs
the real built website on this machine with two made-up members. The app is one, the
script is the other, with the same chat code and encryption core. It needs a
throwaway build:

1. Copy `mobile/e2e/signed-in.tsx` over `mobile/src/trigger-auth.tsx`, so the app is
   signed in as the made-up member. Restore the file after the build.
2. Make a certificate for `tngo.tv` and make the build trust only that one in
   `network_security_config.xml`.
3. Build with `EXPO_PUBLIC_TRIGGER_NATIVE_READY=true` and
   `EXPO_PUBLIC_TRIGGER_CLIENT_ID=isolated-web-client`.
4. Start `node mobile/e2e/chat-service.mjs <key> <cert> 443` and let the emulator
   resolve `tngo.tv` to this machine only.

Never sign, upload or hand out that build. An emulator without KVM works too: set
`ANDROID_I_WANT_MY_TCG=yes` and start it with `-accel off`. It is slow, so allow
extra time.
