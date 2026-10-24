# Command App continuation — source correction, not native acceptance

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

The editable lesson body has deliberately not been changed to unmount on every
background event. It retains uncertain note/quiz submission state; blindly
replacing its lifecycle could discard the request identity and allow duplicate
submission. Its player already pauses on navigation blur and disables background
playback. Complete lesson revalidation while preserving drafts and ambiguous
transactions remains separate work; this correction does not certify it.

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
| `POST /api/academy/odoo/progress` and `POST /api/academy/odoo/lessons/:courseId/:lessonId/{content,notes,forum}`; preview writes | Existing authenticated routes also enforce same-origin writes. The native transport intentionally omits cookies, Origin and browser fetch metadata. | Existing API owners must define/approve native writes while preserving authorization and CSRF controls. No server guard was removed and no forged browser headers were added. |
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
