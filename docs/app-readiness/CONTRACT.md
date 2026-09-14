# App workspace, scope and contracts

Baseline: isolated local clone of Central `/srv/ammosync/workspaces/tngo-central-so4`, branch `codex/app-readiness-20260914`. Clone uses independent Git metadata and no hardlinks, so no owner checkout/worktree metadata was changed. HEAD baseline `bde42766c2b89f7dfe8d825784d4ae30fe6948c5` includes all three FINISH handoffs and Central shared recovery/navigation/text fixes. Initial pointer v82 `125d0fd`; subsequent read shows v83 now releases this baseline. Preserve Central's existing backup receipts and all owner history. User's new assignment authorizes this app checkout; no replacement website or deployment. Central integrates the narrow shared diff.

## Engineering decision

| Approach | Assessment |
| --- | --- |
| Expo / React Native — selected | Shared TypeScript expertise, actual native stack/navigation and platform video; separate UI and explicit auth boundary. SDK56 selected for compatible installed RN0.85.3 and Clerk4.6.6. Lockfiles pin resolution; not a claim SDK56 is latest. |
| Capacitor | Reuses website presentation but current Vinext server/D1 code cannot become a packaged static client; hosted shell needs auth, navigation and store utility work. |
| TWA | Browser-backed Android distribution only; cannot deliver native iPhone scope. |
| Swift + Kotlin | Two independent UI implementations; no current requirement justifies that maintenance cost. |

Platform references: [Expo SDK56](https://expo.dev/changelog/sdk-56), [Expo video](https://docs.expo.dev/versions/v56.0.0/sdk/video/), [Capacitor](https://capacitorjs.com/docs), [TWA](https://developer.chrome.com/docs/android/trusted-web-activity). Expo native modules require development builds. Installed Clerk4.6.6 types and exports were inspected because the skill examples target3.6; stable `useSSO` still returns session plus `setActive`. No beta native auth UI or provider strategy is mounted in the fixture build.

## Inventory and route mapping

| Native route | Current website source / coverage | Proposed mobile contract / gap |
| --- | --- | --- |
| Catalogue, Watch | `app/api/v1/catalog/home`, `playback-sessions`, `playback/content/[episodeId]`, official-channel media playback/source. Episode/device catalogue has its own position semantics. | `GET /api/mobile/v1/catalogue`; `POST /api/mobile/v1/playback` returns authorized media URI, expiry, revision and reviewed subtitle metadata. Server projects only approved, published, rights-cleared records. Mobile endpoints do not exist yet. |
| Library | `app/academy/library/page.tsx` calls server-only `getLearnerAcademyLibrary`; no library JSON endpoint. | `GET /api/mobile/v1/library` maps server-owned grants to Course DTO; no caller account ID accepted. |
| Lesson | `GET /api/academy/learner/courses/[courseId]`, POST lesson playback, POST course progress | `GET /api/mobile/v1/courses/{courseId}/lessons/{lessonId}` and `POST .../progress`; adapters reuse Academy authorization and transaction helpers after review. |
| Account | Clerk web SDK and `/api/account/access`; privileged workspace links excluded from native scope. | Native Clerk identity; minimal account DTO. Account deletion requires approved orchestration and retention, not deletion of Clerk alone. |
| Deep links | Native stack recognizes `tngo-preview://catalogue`, `watch/system-test`, `library`, `lesson/demo-course/demo-lesson`, `account`. | Exact `tngo-preview://sso-callback` reserved for SDK system-browser callback; never maps to privileged routes. Production scheme/associated links need identifiers and domain association receipts. |

PWA baseline had SVG-only icon, no stable ID/scope, no SW/native project. Added public PNG assets, manifest, `/install`, `/offline` static document and SW. `app/layout.tsx` adds Apple icon and one lifecycle/help component. Root TS/lint config excludes the independently checked native project. Root dependency lock, worker/auth/API/schema/hosting configuration remain unchanged.

Typed fixture DTOs and API interface: `mobile/src/contracts.ts`. Library progress is percentage/completion only, never a seek position. Do not mix viewer episode `resumePositionSeconds` with Academy percentages. Media tokens can remain valid up to two hours after issue under the existing server behavior; revocation prevents new grants, not buffered playback or instantaneous token invalidation.

## Proposed mobile/v1 auth and errors — integration gate, not deployed

- Separate `/api/mobile/v1/*` boundary: verify Clerk signature/JWKS, exact issuer and mobile audience/authorized-party contract, expiry, active non-pending session, verified user, locked/banned state. Derive subject on server; deny forged identity headers, browser cookies and paired-device tokens at this boundary. Central/Academy must review actual native claims before defining accepted audience/azp; do not simply accept missing azp.
- Existing `lib/server/clerk-customer.ts` enforces web origins and verified identity. Viewer routes deliberately treat bearer as opaque paired-device token via `lib/server/request.ts`; web writes use `requireSameOrigin`. None is weakened. Client must not spoof Origin or `sec-fetch-site`.
- Version in path. JSON DTO validated at runtime, `Cache-Control: private, no-store` for every private success/error, no redirect-based API session refresh. Entitlement checks on each lesson/progress/playback action. Foreign course/lesson returns 403 or nondisclosing404 consistently; owner chooses that policy through Academy.
- Proposed error envelope `{error:{code,requestId}}`, codes AUTH_REQUIRED401, FORBIDDEN403, NOT_FOUND404, CONFLICT409, RATE_LIMITED429 (Retry-After), UNAVAILABLE503. No raw SDK/database messages, emails or signed URIs in errors/logs. Existing endpoints have other envelopes: explicit server adapters required; no claim of wire compatibility.
- Progress POST needs event/idempotency key, lesson/course binding, expected revision and percentage0–100; reuse the same key on explicit retry, conflict on changed payload. The fixture only models percentages. Transport does not automatically retry writes or queue offline work; production adapter still needs the server revision DTO.
- Prepared transport fixes one HTTPS origin, allows only mobile/v1 paths, uses credentials omit, redirect error, no-store, bearer from the active session and a15-second request timeout. It aborts and discards late responses on session change. Bounded response validators must be supplied by the future adapters. No transport instance is mounted now.

Clerk preparation lives in an unmounted module: `ClerkProvider` plus SDK `tokenCache` backed by secure storage, `useSSO` system-browser flow with exact redirect and cancellation/missing-requirements results. No token is put in AsyncStorage, URL params or logs. Before wiring: add the current `@clerk/expo` config plugin and rebuild (review any raised iOS minimum), designated mobile publishable key, Native API enabled receipt, provider-enabled receipt, verified callback registration, actual session claim contract and server adapter. Do not run Clerk init or alter dashboard settings. Future logout must await SDK signOut, clear transport and caches, remove private navigation/player state; failure keeps account visible with retry. Current fixture account changes remount navigation and discard the API instance.

## Decisions versus defaults

Engineering defaults: viewer/learner routes only; explicit fixture banner; in-memory session data; no persistent content, background playback, PiP, offline video, push, purchase links, charges or Operations controls. API/auth remain unconnected until authorized configuration and contract exist.

Owner decisions still needed: publisher/identifiers, supported OS/device range, territory/age declarations, cleared content and caption rights, consumption-only vs store purchase policy, account/deletion retention, UGC operator and support recipient. These do not prevent the local foundation and installable-web work. They do prevent claiming a release-ready native application.

Current generated core iOS minimum is16.4; the final Clerk/native build may raise it. Do not promise an older support floor before native compilation. React DOM is pinned to19.2.3 to satisfy Clerk optional peers consistently with Expo React; TypeScript6.0.3 follows the installed SDK compatibility recommendation.
