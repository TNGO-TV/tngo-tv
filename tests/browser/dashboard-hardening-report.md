# Dashboard visual and E2E hardening

Scope: Brand/Channel Studio, owner Studio, Account, isolated load smoke, and the additional Verify accessibility gate. The branch does not change global CSS, Homepage, Social, dependencies, deployment, workflow triggers or security settings.

The shared dashboard has a sticky 248px grouped sidebar, mobile drawer, header offset, five-card KPI strips, inline SVG reports and illustrated empty states. Account navigation persists across subtabs. Existing editing, channel permissions and sign-out behavior remain in their existing handlers. Channel changes immediately discard the previous channel's displayed overview.

Channel reporting reads the current server identity and active channel membership on every server-action call. All four data queries bind both organization and channel IDs. Views are from `film_view_totals`, never playback grants. Watch minutes use `watch_time_sessions.credited_ms`, assigned to the session start date. Follows count currently retained follows created within the window; they are not attributed viewer conversions. Both current and previous 7-/30-day windows are UTC and include today. Store and Zin.Zan click attribution is unavailable and is not manufactured. Account cards describe the returned course purchase records, including the API's latest-50 limitation.

## Audit #32: isolated load smoke

Run `TNGO_K6_BINARY=/path/to/k6 node tests/browser/dashboard-hardening-load.mjs` after a production build. The runner owns an ephemeral loopback Miniflare instance, applies actual migrations and creates a fresh synthetic owner session. It removes its private fixture file and disposes the instance after the run. There is no external target option, production credential or live checkout.

Measured with k6 1.4.2: 8 concurrent readers for 20 seconds and 25 synthetic funnel writes. The final run (while repository/browser tests were also active) completed 419 total requests including setup. Overall p50 **359.635 ms**, p95 **910.754 ms**, p99 **1,196.149 ms**. Unexpected error rate **0%**; exactly **10 accepted writes** and **15 expected HTTP 429 writes**. All smoke thresholds passed. These are local smoke timings, not production capacity claims. The earlier uncontended smoke measured p50 73.435 ms, p95 119.384 ms, p99 183.029 ms with the same zero unexpected error rate.

## Browser and accessibility suite

Run `node tests/browser/dashboard-hardening-suite.mjs`; optional `--browser=chromium|firefox|webkit` and `--width=390|1440|1920` restrict the matrix. Default: Chromium, Firefox and WebKit at 1440×900 and 390×844. The tests use the built Worker, disposable migrated D1 and per-run synthetic identities. Only the identity/payment providers are local stand-ins; application pages, APIs and server actions are real. Public journeys browse only. Separate subtests exercise each requested public route, dashboard and account subtab; Studio tabs, navigation disclosures and footer links are exercised through real browser controls. Screenshots and structured axe/geometry/error receipts are written to `artifacts/dashboard-hardening/`.

Zero critical/serious WCAG 2.1 AA violations are required. Console errors, failed local requests, horizontal overflow, sidebar clipping and distorted SVGs remain failures. The original accessibility gate is unchanged. Reporting security/data-source tests run alongside the browser gate.

## Coordination boundary

`/brand-studio` is explicitly retired in canonical main: `tests/retired-routes.test.mjs`, `tests/studio-frame.test.mjs`, `lib/domain/access.ts` and `lib/server/clerk-customer.ts` agree that `/channel-studio` is the active entry. Restoring the requested URL requires coordinated route-map, authentication-path and fixture/test updates outside this lane. The test for `/brand-studio` retains its HTTP 200 assertion and reports the actual 404; it is not silently substituted. The same shared dashboard is additionally exercised at `/channel-studio`.

`/contact` is absent from the canonical route map and returns 404. No route alias or assertion is changed in this lane.

Verification receipts and final known failures are recorded in the PR body. A failing suite is not a release approval.

## Review evidence and boundaries

The native browsers were installed and launched locally: Playwright 1.56.1 Chromium, Firefox and WebKit. Firefox required running outside the nested process sandbox. WebKit used user-local shared libraries because this environment has no package-manager elevation; the actual WebKit binary launched successfully. GitHub's existing `playwright install --with-deps` setup is unchanged.

The local Wrangler version was 4.175.0. Both browser and load harnesses create private, disposable migrated databases, deny unconfigured outbound providers, generate synthetic identity material for each run, and delete temporary credentials at shutdown. No production customer identity, customer data, remote load target or live checkout is used.

A private draft channel's Appearance tab also requests `/api/v1/channels/pof-usa/official-media`, which returns 404 because no public profile exists. That API lives outside this lane. The final browser assertions continue to record this failure; they do not intercept the application response or exclude console errors.

Owner coordination is required for the retired `/brand-studio` entry, the absent `/contact` route, the exact public `/social` entry and the public-media contract for unpublished channels. Homepage #506 owns contact registration; Social #507 owns the public Social landing. Do not merge this draft until these failures and the repository/CI results are resolved.

The signed-out `/social` smoke redirects to `/sign-up` in every engine and width. An earlier run inherited a member identity from the repository session helper; the isolated harness now explicitly disables that fallback and asserts that public journeys have no identity. The earlier signed-in run also logged a `social.stories.brand` exception from `getPublicFlaresPage`. Neither finding is claimed resolved.

## Verification record

- Final `TNGO_VERIFY_PART=checks node scripts/cloud-verify.mjs`: type-check, lint and production build passed (0 lint errors, 125 existing warnings).
- Full repository run: **1,932 tests; 1,920 passed, 12 failed**, no cancelled tests. This full run preceded the final stylesheet/readiness fixes. It is not a green final-head result.
- Final focused regression run: **14/14 passed**, covering reporting authorization/data sources, Studio rendering, CSS ownership/coverage and Tailwind output stability. The two stylesheet coverage failures were repaired and pass focused reruns. The tracked-source build-copy failure was repaired by staging the new files, then both Tailwind reproducibility/coverage tests passed against the final build.
- Existing `tests/studio-overview-comparison.test.mjs` still fails through `tests/browser/t9-channel-studio.mjs`: it expects one visible `Zin.Zan` button at mobile width before opening the new drawer (actual zero). That helper is outside this lane. Its original harness also lacks the synthetic encryption binding supplied by the new isolated suite.
- Other unresolved full-suite failures: `broadcast-player-browser`, `counted-free-film`, `mux-data-browser`, `public-navigation-speed`, two `public-visitor-routes` cases, `t5-invited-member`, and `t6-academy-journey`. Their assertions remain unchanged. They have not been established as unrelated regressions by a clean baseline run.

The browser JSON receipt distinguishes the earlier complete route matrix from the final dashboard and explicitly signed-out Social reruns. It contains **120 route cases: 96 passed, 24 failed**, across **471 inspected states**, with **zero critical/serious axe violations**. The failures are the four route/API contracts above, repeated in all six engine/width combinations. The final dashboard reruns exercise mobile drawer navigation and the Upload Video/New Flare actions without submitting content.

Disposable integration testing combines verified candidate patches from Homepage #506 and Social #507 without changing this branch or creating a merge commit. Its candidate commits, composite tree and results are reported separately in the PR body; they are not exact-PR-head CI evidence.

## Screenshots (synthetic data)

All images were captured with 1440×900 or 390×844 viewports; full-page captures retain the remaining content below the fold. Brand charts show synthetic fixture activity, not customer analytics.

| View                                        | Desktop                                        | Mobile                                       |
| ------------------------------------------- | ---------------------------------------------- | -------------------------------------------- |
| Brand Overview, active Channel Studio entry | [1440px](dashboard-hardening-brand-1440.png)   | [390px](dashboard-hardening-brand-390.png)   |
| Studio Admin                                | [1440px](dashboard-hardening-admin-1440.png)   | [390px](dashboard-hardening-admin-390.png)   |
| Account                                     | [1440px](dashboard-hardening-account-1440.png) | [390px](dashboard-hardening-account-390.png) |

The final accessibility fixes include semantic table headers/cells, keyboard-focusable scrolling tables, high-contrast access buttons, a sticky Admin sidebar heading, and a constrained Flare photo input. Account and its sidebar destinations passed every final browser/width combination with zero critical/serious axe violations and no recorded browser errors or geometry failures.

The clipping check measures the actual visible public header and its CSS height. Operations routes deliberately omit that header; an unused root height variable does not represent an obstruction. Sidebar headings must still remain inside the viewport. The Brand review table uses a keyboard-focusable horizontal region at mobile widths, retaining readable columns rather than splitting labels into narrow fragments.
