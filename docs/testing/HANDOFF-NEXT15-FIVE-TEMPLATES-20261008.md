# Five-template controls and permissions checkpoint — 8 October 2026

Original Task 2: continue the approved Brand, Creator, Instructor/Teacher, Business and Personal structures on the existing application.

## Source and fixes

Base: 0978f648bb95ff751360758f7f4a797f4aeee168. Branch: codex/tngo-next15-five-templates-20261008. Isolated VPS checkout: /srv/ammosync/workspaces/tngo-next15-media-20261008.

Browser reproduction found Course Studio returned a stale-save error asking for refresh without any refresh control. Actual denied mutations also left private course fields visible. The existing shared Brand/Creator/Business editor had the same private-state retention after persisted membership revocation.

- Course Studio now provides a refresh control, retains valid unsaved fields through transient outages, provides an expandable saved-brief comparison, and blocks stale mutations until refreshed. Actual 401/403 responses clear loaded private workspace state and retry keys. A changed actor remounts the course form; refreshed scope no longer retains a missing selected course. Existing Instructor component, navigation, permissions and publication routes are preserved.
- The shared Brand/Creator/Business profile editor clears its private profile, draft, review confirmations and disclosure after 401/403. Transient 503 failures and 409 conflicts retain the user's draft. A denied profile is labelled unavailable.
- No schema, package, public profile helper, provider, billing or production changes.

## Executed evidence

- 106 focused Node tests passed, 0 failed, 0 skipped. Includes six new fully migrated SQLite tests using actual membership guards, real template-workspace resolution and actual profile/course/private-account handlers; existing authoring, templates, CAS, public-profile and Personal regressions.
- 30 combined Chromium journeys passed, 0 browser errors, at 390 and 1440 pixels. Actual hub server JSX links lead to actual shared profile editor, CourseStudio and Personal form. Checks include owner/editor/viewer/member/signed-out roles, persisted revoked memberships, stable identity rejection, initial loading, transport failure/retry, save/reload, concurrent changes, private account change, keyboard actions, no horizontal overflow and preserved drafts.
- Existing Business browser suite rerun: all 5 journeys passed, including private draft, explicit identity review, owner publication, public desktop/mobile projection, identity revocation and denied access.
- TypeScript no-emit passed. Canonical lint passed with 0 errors and 71 existing warnings. git diff --check passed.
- Desktop hub and mobile Course Studio screenshots visually inspected; existing palette and structure retained.

Evidence: docs/testing/evidence/NEXT15-FIVE-TEMPLATES-20261008/. Before reports preserve two Course Studio failures and three shared-profile revocation failures. Final combined report includes actual HTTP status telemetry without private request bodies or credentials.

Commands: node --test tests/page-template*.test.mjs tests/brand-public-profile*.test.mjs tests/business-public*.test.mjs tests/creator-public-profiles.test.mjs tests/community-profile*.test.mjs tests/personal-profile-acceptance.integration.test.mjs tests/academy-authoring.integration.test.mjs tests/academy-course-templates.integration.test.mjs tests/version-48-academy-cas.test.mjs tests/version-48-academy-ui.test.mjs; node node_modules/typescript/bin/tsc --noEmit; node node_modules/eslint/bin/eslint.js . --ignore-pattern dist --ignore-pattern .next --ignore-pattern .sites-runtime --ignore-pattern .wrangler. Run scripts/acceptance/page-template-workspaces.mjs and business-profile-browser.mjs with existing TNGO_PLAYWRIGHT_MODULE/TNGO_CHROMIUM_PATH and checkout TMPDIR.

## Exact boundaries and remaining gates

Implemented and tested in the isolated VPS lane; integration/full canonical verifier and deployment are separate root-owned steps. This checkpoint is not a production release or a claim that every original task is complete.

Browser execution uses actual React components, actual scoped handlers/services and one real migrated SQLite fixture. Verified identity ingress and prerequisite identities/artwork/provider metadata are explicitly synthetic. Native HTTP hosts the fixture, Next Link becomes a native anchor, and SiteHeader is omitted. This proves component/handler flows but does not replace deployed Next/RSC, real Clerk, Cloudflare binding, Odoo, checkout or provider acceptance. No external browser requests, new accounts, real content uploads or live data mutations.

Task 2's combined component and handler permissions/recovery gates are now exercised together. Deployed combined runtime/navigation and real identity propagation remain separate acceptance gates. Existing exact Personal unknown-public-route/privacy tests are rerun within the 106 checks; Personal stays private and saving grants no consent or public membership. Brand Premium remains owner-approved 12+12; Standard remains unconfirmed fallback. The five structures do not imply completion of merchandise, booking, video infrastructure or real regional/provider acceptance.

Post-checkpoint audit: preserved the explicit unavailable-course message for an unknown initial ?course= link. The browser now executes actual CourseStudioPage parameter handling and checks unknown and valid links at both widths. This follow-up corrects the new selection fallback before root release; no requested course is silently substituted. Type-check and the complete 30-journey browser matrix pass after this correction.
