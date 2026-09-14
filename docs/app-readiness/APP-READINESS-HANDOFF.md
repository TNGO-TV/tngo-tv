# TNGO app-readiness handoff — 14 September 2026

**The five-point local engineering package is complete for Central review. Installed-device, native-binary, hosted/provider and store readiness remain open.** Central retains integration, release and final hosted acceptance. No further numbered fixture checkpoint is created.

## Source and integration

Workspace: `/srv/ammosync/workspaces/ammosync-housekeeping-v51/tngo-app-readiness`.
Branch: `codex/app-readiness-20260914`.
Implementation/evidence commit: **`6bc607b5823d8ac97f2cf2eb82e16a3f065f5ae5`**.
Baseline: `bde42766c2b89f7dfe8d825784d4ae30fe6948c5` (Central shared-finish commit, now released as v83; initial v82 was reconciled).
The following documentation-only commit contains this handoff; the coordination `APP-READINESS-RECEIPT.json` pins the final branch tip. All prior Public/Academy/Studios commits and existing backup receipts are preserved. Independent clone/worktree metadata avoids changing another owner's checkout. No push or merge was performed.

Central can fetch this local branch into its integration checkout and review the diff against the baseline. Integrate the entire branch rather than replaying older owner packages. Shared surfaces are **`app/layout.tsx`** (Apple icon and lifecycle/help entry), **`tsconfig.json`**, **`eslint.config.mjs`** (separate native project checks), **`.gitignore`**, existing **`public/manifest.webmanifest`**, and the older manifest assertion in **`tests/version-29-brand-studio.test.mjs`**. No shared recovery/navigation/text fix was redone. Root package/lockfile, worker/auth/API code, schema/migrations and hosting bindings remain unchanged; hashes prove this in [validation.json](evidence/validation.json).

## Five-point disposition

1. **Workspace/contract:** selected Expo/React Native against Capacitor/TWA/native alternatives; inventory and exact viewer/learner route/API mapping in [CONTRACT.md](CONTRACT.md). Existing viewer bearer tokens are paired-device tokens; browser cookie/origin protections are preserved. Mobile/v1 is a proposed explicit integration boundary, not an implemented server API. Library currently has no JSON endpoint. Provider and business inputs are named separately from technical defaults.
2. **Installable web:** approved existing logo derivatives192/512/maskable/Apple180; stable manifest ID/scope; `/install` instructions and supported-event install control. Generic static `/offline` plus four icons are the only cached resources. No API/auth/course/private/media/OAuth cache or write replay. Worker updates wait until all controlled windows close. Built-worker/privacy/offline/two-window/draft/actual video checks pass. Physical installation and real Clerk logout remain pending.
3. **Native foundation:** isolated Expo56/RN0.85.3 screens for Catalogue, Watch, Library, Lesson and Account with native stack, test captions, connection/retry states, percentage progress and memory/session clearing. Synthetic accounts and bundled existing system-test media are explicitly labelled. Prepared Clerk4.6.6 system-browser/secure-cache module and typed bearer transport are unmounted; no real provider configuration exists. Native iOS/Android Hermes bundles and generated projects are available locally; no IPA/APK was built or native UI launched on a device/simulator. Fixture captions are inline, outside native fullscreen; final media needs reviewed embedded tracks.
4. **Store/operations:** [STORE-OPERATIONS.md](STORE-OPERATIONS.md) provides identifiers, pinned build/signing/CI plan, resolved SDK inventory, privacy/deletion map, age/territory/review/support materials, official-policy sources, actual brand-enquiry/link/UGC journey audit and commerce alternatives. It does not select owner commerce policy. No provider settings or store submissions changed.
5. **Validation/finite handback:** results below, source/bundle hashes, physical/TestFlight/Play scripts and exact inputs are retained. [DEVICE-ACCEPTANCE.md](DEVICE-ACCEPTANCE.md) distinguishes web/native/hosted evidence, including the account-specific Play12-testers/14-continuous-days gate and TestFlight expiry/review requirements. Applicability depends on the publisher account; no testing period was performed here.

## Executed validation

| Command / evidence | Result and limit |
| --- | --- |
| `node scripts/cloud-verify.mjs` | Site identity, types, lint, production build and **437/437 tests across56 files passed**. Full lint69 warnings/0errors; one new unused harness import was subsequently removed and final focused lint is clean. Existing warnings remain. |
| `TNGO_PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs node scripts/acceptance/app-install-built.mjs` | **31 built Chromium checks pass**; fresh built Worker and real SW behind a loopback proxy. MIME/dimensions/styles, generic offline/reconnect, denial preservation, synthetic account-switch cache probes and waiting update preserve draft/video. Owns ports5197/5198. |
| `npm ci` in mobile (this run used the populated offline cache) | Clean native lockfile install passed without peer-check bypass. |
| `npm run typecheck`; `node tests/contracts.test.mjs`; `npx expo install --check` in mobile | Types pass, **7 contract tests pass**, SDK dependencies up to date. Tests cover account scope, offline writes, malformed data, token isolation and late-response disposal. |
| `npm run export`; `npm run prebuild` in mobile | iOS/Android Hermes exports pass; both native projects generate from pinned `expo-template-bare-minimum@56.0.35`. No signing/compilation claim. |
| `expo run:android`; `expo run:ios` attempts | Blocked before compilation: Android SDK/adb absent; iOS requires macOS. Evidence retained; not marked passed. |
| Final npm audit |29 moderate dependency paths across three root advisories;0high/critical. Review/remediation remains a release gate, not a clean-security claim. |

[Evidence/validation manifest](evidence/validation.json) hashes every changed source and protects unchanged auth/hosting surfaces. Final native bundle SHA256 values (ignored local export artifacts, not signed binaries):

- `mobile/dist/_expo/static/js/android/index-ea04f97a69461e97d4b6a492657c4bf9.hbc`: `a298ba03d4574a2e3ea924e4a9cda1a33ba530b96f8c40514abb3c0ee46ba2a4`
- `mobile/dist/_expo/static/js/ios/index-f009d387866bb3bbe120a98277522937.hbc`: `bd05c00798ccfb407da72a21bb4216aaf85e3c3c772b016188f3b1aafce685e0`

[Validation notes](VALIDATION-NOTES.md) preserve failures and fixes: canonical offline redirect, activation timing, awaited cache misses, stale built CSS, temporary quota, Expo template mismatch and React peer resolution. Local D1 is unseeded; homepage partner/social APIs return missing-table500s while public pages render existing empty/error states. Reconnect evidence establishes return to the network page, not populated hosted data. No real private-account/HTTP-media-cache or physical acceptance is inferred from synthetic probes.

## Remaining gates and smallest next actions

- **Central:** review/merge the narrow shared files plus isolated mobile project, then validate/release the combined web candidate using Central's existing authority. This task did not deploy. A receipt is saved for coordination; no Central acknowledgement is claimed.
- **Central + Academy/provider holder:** supply the designated mobile publishable key, Native API/provider/callback receipts and approved bearer claim contract; implement reviewed mobile API adapters without changing web CSRF policy. Then wire the prepared client and perform real account/entitlement/privacy tests. Native sign-in, deletion and live content are currently unconnected.
- **Build/test owner:** provide authorized Android SDK/JDK and macOS/Xcode or hosted-build access, confirm identifiers/signing custody and supported OS floor, produce signed internal builds and execute the physical script. Current generated core iOS floor16.4 can rise with the Clerk plugin; do not promise device support from project generation.
- **Product/content/legal/operator:** choose territories/ages and consumption-only versus store billing; nominate rights-cleared content/captions; supply retention/deletion and support/report/block/appeal decisions. Audit full firearms-related enquiry/link/content journeys before inclusion. Current native fixture excludes dealer/enquiry/purchase/Studio paths.
- **Dependency/release owner:** assess29 moderate audit paths and compatible fixes before native distribution; complete real caption/fullscreen, accessibility, offline/upgrade and account-switch evidence. Hosted OAuth/private media, actual deletion, UGC enforcement, applicable paid-track and off-host recovery gates from Central remain open.

No imports, resets, production-data mutations, publication, real enquiries/messages, charges, deployment, provider settings changes or store submission occurred. Local engineering ownership is handed back as this finite package; integration and release remain with Central.
