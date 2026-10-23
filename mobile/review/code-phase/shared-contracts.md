# App client integration follow-up

PR #30 remains draft and incomplete. These are client implementations and source-level findings, not installed-device acceptance. No other lane's backend changes were merged into `codex/app`.

## Implemented client paths

- Film actions use PR #31's `GET` / `PUT /api/v1/watch/:itemId/actions`. Hit/Miss share a reaction field; Bunker is independent. The UI only displays server-confirmed state. One request runs at a time. An uncertain/rejected write requires a fresh read before another toggle, without automatic retries. Account changes and unmounts discard late results. Flip records an action only after the share API reports sharing.
- Enrolled courses use `GET /api/academy/learner/courses/:courseId`. Course identity, enrollment status and lesson membership are checked before `GET .../lessons/:lessonId/playback`. Only signed Mux HLS is accepted for lessons. No manifest or entitlement is persisted as offline permission.
- Native lesson navigation, playback, module expansion and completion use returned Odoo records. `POST /api/academy/odoo/progress` is followed by a fresh course read; a successful write alone does not mark completion locally. The generic action cannot complete quizzes. Failure requires explicit reload. Account changes clear requests and screen state.
- Signed-in catalogue selections open the enrolled-course route. Anonymous public course browsing still opens the website. A missing enrollment offers the existing public course link. This preserves public browsing while the public detail HTTP projection is absent; it is not native sales/checkout acceptance.
- News classification reads editorial `section`, normalized to PR #34's four values. Missing Section defaults to Feature, matching that domain's default. Legacy `series` is never used to invent an editorial section. Empty rows remain hidden.

## Exact shared dependencies — Blocked

| Source inspected | Existing contract | Missing or incompatible part |
|---|---|---|
| Integration `c0b6ec7fcee518d34e7b5c7cdce2ac2798f3904e` | Mobile catalogue, brand, film and playback APIs | No mobile learner library, film actions or offline contract at this base. |
| Watch PR #31 `086b5c22e7b49db9630e4fe13394caf1dd6fae7f` | `app/api/v1/watch/[itemId]/actions/route.ts`, `{reaction, bunker, flipped}`; PUT `{kind, active}` | `requireViewer` treats Authorization as an opaque D1 device token; this App uses a Clerk JWT. PUT also calls `requireSameOrigin`. The App does not forge Origin, Sec-Fetch-Site or actor headers, or create device credentials. Shared native authentication/write compatibility is required. |
| Academy PR #36 `7a3315d6228e211300f438bbfc9178f68e279100` | Enrolled-course GET dispatches `odoo_*` IDs to `odooLearnerCourse`; playback authorizes membership before signing; `/api/academy/odoo/progress` completes a lesson in Odoo | `odooLearnerLibrary` / `academy-source` expose the owned library only as server functions, with no HTTP list route. The catalogue diagnostic is not ownership evidence. Public course detail (intro/preview/outline/price/ratings) also lacks an HTTP projection. Writes require same-origin checks; Clerk authorized-party compatibility for native sessions remains unverified. |
| Academy PR #36 offline | Signed streaming manifest after enrollment check | No downloadable rendition/offline licence contract, allowed offline lifetime, revocation/revalidation policy or account-bound download authorization. Streaming permission is not download permission. Native offline save remains unimplemented; caching HLS is not treated as owned offline access. |
| Home/News PR #34 `4bed31fb4c38f70a283a66c58c48de9de8ab8b1a` | `publishedHomeMedia()`, `homepageNewsFeed()`, calendar server reads; domain `NewsRowFields.section` | `/api/v1/homepage` still returns the old six-section `content` document. No HTTP projection of approved `home_media` slots/calendar was found. `/api/v1/news` maps `toFeedItem`, which omits `section` and subcategory. No guessed endpoints, hardcoded media assignments or invented copy were added. |

The API owners need to expose these authoritative records through the shared API. This App PR does not create a second backend or duplicate course, price, enrollment, rights or Odoo state.

## Remaining implementation and acceptance gaps

My learning is still a website link pending a library HTTP contract. Native public course sales/preview, checkout, full lesson tools, news article detail, creator discovery, complete Home sections and offline storage are incomplete. The enrolled-course and lesson UI is a partial implementation of frames 82:11000 and 82:11333, not a checked visual match. Missing shared icon assets and real populated authenticated screenshots remain failures. The Maestro learning flow still intentionally fails at the absent native My learning screen; it has no conditional skips.

Previously recorded test-site and Figma asset HTTP 403s remain held, without retry or alternate-route bypass. No credentials were created/configured. EAS project identifiers/token and Clerk setup remain absent in the saved cloud environment; no APK exists and iOS credentials are unverified. No workflow was edited or dispatched. Browser captures and synthetic unit responses are not APK/device/Maestro execution or live Mux acceptance. Lighthouse mobile >=90 has not been established.
