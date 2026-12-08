# Command App continuation — source correction, not native acceptance

> Historical record. Figma was retired on 6 Dec 2026 (see docs/handoff/decisions.md). Every Figma instruction, frame reference or Figma check in this file is void.

PR #30 remains draft. This isolated continuation starts at
`993c7746666e5cce006b80f2b14192ead968c90a`; it does not import or reimplement
the other lanes' server changes.

## Corrected read lifecycle

Brands, a Brand channel, Watch catalogue, Academy catalogue and the read-only
enrolled-course screen used requests tied only to component mounting. Native
stack navigation can keep these components mounted. A return to the screen or
the foreground therefore retained old published records or enrollment progress
without asking the existing API again.

These five views now use the existing focus-aware read hook already used by
Home, News, calendar, public courses and My learning. Backgrounding or blurring
clears the displayed response and aborts in-flight reads; returning starts a
fresh GET. A withdrawal/error does not restore the previous successful data.
The transport, parsers, authentication headers, server policies and visual
layout are unchanged. There are no automatic write retries.

Six regressions execute the actual production screen functions, read hook,
read store, transport and parsers with controlled navigation/AppState events
and local HTTP response fixtures. All six failed before the correction and
passed after it. They cover all five screens, foreground/refocus reads,
withdrawal without a stale fallback, GET-only activity, and abort/discard of a
late enrolled-course response. Controlled hooks do not establish native device
behavior or Figma parity.

## Lesson return and pending edits

The follow-up correction retains the editable lesson body and visited tools while
performing the existing learner-course/lesson/playback GETs on focus or foreground.
Until these reads succeed, lesson content is hidden, pointer and accessibility
interaction is disabled, and the main and nested checkpoint video surfaces are
released. An error or withdrawal keeps this gate closed; Back to course and Retry
remain available. Delayed responses from an earlier read cannot reopen it.

This does not unmount note or quiz editors. Their draft, assessment revision,
answers and uncertain request identity remain intact. Successful completion asks
for fresh authoritative progress rather than installing an old write response.
A completion received after blur/background cannot reopen the screen or start a
new authorization request: the read hook now checks its focused/active state even
for manual retry. No writes are automatically replayed. A changed lesson type
stays closed instead of silently replacing an editor. Retained assessment content
is an editing snapshot, not a claim of current assessment revision; the existing
server revision and submission checks remain authoritative.

Checkpoint videos also refresh their own existing learner/preview playback GET
on return; a newly withdrawn checkpoint cannot reuse a cached manifest. This is
fresh authorization under the existing server/catalogue cache semantics, not a
promise of instant provider publication invalidation or a new entitlement policy.

Nine focused regressions execute the actual lesson/quiz/note/Player functions and
read hook with a controlled hook scheduler and local responses. They check pending
and denied access, late successful responses, retained quiz UUID/revision/answers,
a pending note draft without duplicate saves, background/blur completion, initial
background focus, nested playback release, and checkpoint-specific refresh.
Together with the six catalogue regressions, all 15 passed on the applied source.
This verifies client lifecycle semantics, not installed-device layout or native
provider acceptance.

## Current shared-contract state

Home/News/calendar and Academy read adapters now exist in integration
`29ba953cdd1665286727a65ae4d0ea094c66060d`. The old statements in earlier
evidence that these endpoints are unmerged describe the previous checkpoint.
Command recorded a successful normal test-Worker deployment for that commit.
That receipt is not canonical-domain or native App API acceptance; this task
made no new request to the previously denied test-site or Figma endpoints.

## Exact remaining native boundaries

| Consumer | Existing server contract | Remaining requirement and owner |
| --- | --- | --- |
| `GET` / `PUT /api/v1/watch/:itemId/actions` | App supplies `Clerk.getToken()` as `Authorization: Bearer`; the Watch viewer resolver reserves bearer for an opaque, active, nonexpired D1 device token. Browser identity arrives through the verified cookie path. PUT additionally requires same-origin browser evidence. | Watch/auth owner must provide or approve a native principal and write contract. A Clerk JWT cannot be converted to a device token by the client. The existing pairing flow allows TV platforms and Studio-owner approval, so it is not a phone exchange. Do not spoof platform or browser identity/origin headers. |
| `GET /api/academy/learner/courses` and `GET /api/academy/learner/courses/:id[/lessons/:lessonId/playback]` | The existing customer/learner path already supports Clerk bearer session tokens: SDK verification checks the configured issuer and allowed authorized party, then resolves the verified profile to a stable authenticated account ID. No device exchange or Origin is required for these GETs. | No missing GET authentication contract is inferred. Runtime acceptance still needs a real configured native-issued Clerk session with the existing allowed claims; that provider evidence has not been supplied. The App cannot fabricate an `azp`, account ID or cookie. Watch device tokens are a separate principal and do not replace learner login. |
| `POST /api/academy/learner/courses/:courseId/progress` and `POST /api/academy/learner/courses/:courseId/lessons/:lessonId/{content,notes,forum}`; preview writes | Existing authenticated routes also enforce same-origin writes. The native transport intentionally omits cookies, Origin and browser fetch metadata. | Existing API owners must define/approve native writes while preserving authorization and CSRF controls. No server guard was removed and no forged browser headers were added. |
| Existing mobile signed-in probe | Independent review found that the installed Clerk SDK returns the verified payload directly, while the reader consumed `.data`. | Shared authentication correction owner is fixing this existing SDK-shape bug separately. A truthful probe result does not by itself supply Watch's device principal or new native write authorization. |
| Owned lesson offline save | Existing endpoints grant signed streaming and transient authorized resource delivery. | Academy/rights owner must supply an account-bound downloadable rendition/license, permitted lifetime and renewal/revocation contract. No route or entitlement was invented here; streaming URLs and temporary files are not offline permission. |
| Home media with only `muxPlaybackId` | Public Home projection supplies the owner-published ID, not a signed manifest or an item identity accepted by the App playback client. | Home/media owner must supply the existing authorized playback contract; the App continues to hide unavailable media rather than construct unsigned streams. |
| News article body | `/api/v1/news` provides feed metadata and the canonical article URL, not the article body. | Home/News owner must supply a published-only body adapter if a native article is required. The App currently opens the test website; this is not a completed native article screen. |

Provider activation, EAS project/token/keystore setup, approved Foundation icon
exports, populated media, APK, installed-device screenshots and Maestro journeys
remain outstanding. No credentials, provider settings, workflow, security policy,
production route or deployment was changed. No APK or native acceptance is claimed.

## Verification

All checks use Node 22.23.4. Evidence lives in the private Command evidence
directory under `app-client-*`. The first mobile dependency install failed
because npm's default cache path `/home/agent/.npm` was unavailable. Using the
existing writable workspace npm cache completed the locked install; no package
lock or dependency version changed. The intervening type-check failed because
Expo had not installed and is not counted as a source pass. Final check results
are recorded in the completion handoff; this document does not relabel a pending
or failed command as successful.


### Check provenance

- First read-screen source commit: `55d44e70bcf5a9b2c22647fd8d489eb439f27c16`.
  Mobile tests: 61 passed; mobile type-check passed. Android and iOS Expo bundle
  exports passed (these are not an APK, installed native app or device journey).
- The first export stopped before bundling because the default `/home/agent/.expo`
  telemetry directory was unavailable. The existing `scripts/sites-env.sh` runtime
  environment, with Expo offline/telemetry-disabled mode, completed both exports.
  No credential, provider login or project setup was performed.
- Full root verification on that source passed type-check, lint and production
  build, but the test process hit its existing hard timeout after test group 2106.
  No assertion failures were printed before timeout. This is an incomplete/failed
  full run, not a green full suite. No automatic rerun was started during the
  Brands performance measurement window.
- `c3df32c1` only corrected the documented Clerk bearer GET contract. The subsequent
  lesson source correction has the focused 15-test proof above. Its final results
  below are separate from the earlier exports and incomplete full run.

- Final application source: `5cce30f98aadccdaf0386d1e56ad54240dd74ddd`.
  Mobile TypeScript check passed; all 70 mobile tests passed (zero failures or
  skips); Android and iOS offline Expo bundle exports both passed. Logs are
  `app-final-typecheck.log`, `app-final-mobile-tests.log`, and
  `app-final-native-export.log`. These results do not imply APK/device acceptance.
- Historical lint checkpoint at `5cce30f9`: repository ESLint deliberately ignores `mobile/**`, so its normal exit status
  is not mobile lint coverage. An additional explicit `--no-ignore` check found
  six existing Player diagnostics (four ref assignments and two mutable-player
  diagnostics). Checking the original App head `993c7746` through ESLint stdin
  reproduced the same six rules/errors; the changed lesson/read/test files had
  none. No lint configuration or suppression was changed. Evidence:
  `app-final-explicit-lint.log`, `app-baseline-explicit-player-lint.json`.
- Complete exact-head repository/GitHub verification remains required. PR #30
  remains draft; this continuation made no remote push, merge or deployment.


### Subsequent Player correction

The six historical Player lint diagnostics above are now corrected in a bounded
follow-up using commit-phase callback/handle refs and per-manifest lifecycle
identity. Explicit mobile lint and TypeScript pass; 74 mobile regressions pass.
The baseline/source findings, exact semantics and acceptance limits are in
[COMMAND-PLAYER-LIFECYCLE.md](COMMAND-PLAYER-LIFECYCLE.md). Earlier bundle exports
and remote CI results do not certify this later source change. PR #30 stays draft.
