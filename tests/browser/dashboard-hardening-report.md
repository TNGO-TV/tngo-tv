# Dashboard visual and E2E hardening

Scope: Brand/Channel Studio, owner Studio, Account, isolated load smoke, and the additional Verify accessibility gate. The branch does not change global CSS, Homepage, Social, dependencies, deployment, workflow triggers or security settings.

The shared dashboard has a sticky 248px grouped sidebar, mobile drawer, header offset, five-card KPI strips, inline SVG reports and illustrated empty states. Account navigation persists across subtabs. Existing editing, channel permissions and sign-out behavior remain in their existing handlers. Channel changes immediately discard the previous channel's displayed overview.

Channel reporting reads the current server identity and active channel membership on every server-action call. All four data queries bind both organization and channel IDs. Views are from `film_view_totals`, never playback grants. Watch minutes use `watch_time_sessions.credited_ms`, assigned to the session start date. Follows count currently retained follows created within the window; they are not attributed viewer conversions. Both current and previous 7-/30-day windows are UTC and include today. Store and Zin.Zan click attribution is unavailable and is not manufactured. Account cards describe the returned course purchase records, including the API's latest-50 limitation.

The compatibility entry `/brand-studio` authenticates and validates the selected channel, then sends a private HTTP 307 to the sole `/channel-studio` workspace. The owner explicitly authorized the exact registry/authentication and invariant-test changes after the retirement in #430 was traced. [Entry decision and scope](dashboard-hardening-retirement.md). An unpublished Appearance draft now shows a truthful empty state and retains saved selections without requesting the public media API. Mobile test helpers open the real drawer after page readiness; their visibility and tab assertions remain intact.

## Audit #32: isolated load smoke

Run `TNGO_K6_BINARY=/path/to/k6 node tests/browser/dashboard-hardening-load.mjs` after a production build. The runner owns an ephemeral loopback Miniflare instance, applies actual migrations and creates a fresh synthetic owner session. It removes its private fixture file and disposes the instance after the run. There is no external target option, production credential or live checkout.

Measured with k6 1.4.2: eight concurrent readers for 20 seconds and 25 synthetic funnel writes, 886 requests including setup. Overall p50 **150.458 ms**, p95 **446.791 ms**, p99 **696.373 ms**, maximum **770.792 ms**. Unexpected error rate **0%**, exactly **10 accepted writes** and **15 expected HTTP 429 writes**; every smoke threshold passed. This run tested the unchanged load paths at application source `2e402f69ed1fb712d2d5d8db82f0b58a31c756bd`. These are local smoke timings, not production capacity claims.

## Browser and accessibility suite

Run `node tests/browser/dashboard-hardening-suite.mjs`; optional `--browser=chromium|firefox|webkit`, `--width=390|1440|1920` and `--route=<registered-route>` restrict the matrix. Default: Chromium, Firefox and WebKit at 1440×900 and 390×844. The tests use the built Worker, disposable migrated D1 and per-run synthetic identities. Only identity/payment providers are local stand-ins; application pages, APIs and server actions are real. Public journeys assert signed-out state and remain browse-only. Separate subtests exercise each requested public route, dashboard and Account subtab. Studio tabs, navigation disclosures and footer links use actual browser controls.

Zero critical/serious WCAG 2.1 AA violations are required. Console errors, failed application requests, horizontal overflow, clipped headings and distorted SVGs remain failures. The seven-line Verify addition runs this suite in the existing browser matrix and uploads its receipts. Existing triggers, permissions, environment and original accessibility checks are unchanged.

The protected-entry cases check signed-out login, an authenticated outsider, an authorized viewer and a different channel. Authorized navigation must reach `/channel-studio?channel=pof-usa`, render the real reporting control and finish with HTTP 200. An authentication page or missing route cannot satisfy the dashboard assertion.

## Verification evidence

- Final application source: `e259cd20d8b355118409c8397b44b615d005c682`; canonical base: `be1b8897c6497e8011c9a4c7ab7a1cb51437c708`.
- Final type-check, lint and production build pass: 125 pre-existing warnings, zero errors. The unchanged 120-second lint bound was retained; a concurrent run timed out and the isolated rerun passed.
- Protected redirect/authentication/retirement unit tests: **45/45 pass**. Appearance/public-profile/privacy tests: **10/10 pass**. The strengthened saved-selection regression also passes.
- Independent native route receipt: **108/120 pass**, **471 inspected states**, **zero critical/serious axe violations**, **zero geometry failures**. All **72 dashboard route cases** pass. The twelve failures are Contact and guest Social on main, repeated over three engines and two widths.
- Compatibility entry: all six browser/width cases pass, plus **24 identity/channel boundary probes**. Unchanged routes retain their completed matrix proof from `2e402f69ed1fb712d2d5d8db82f0b58a31c756bd`; the six changed entry cases were rerun at the final application source.
- All six unpublished Appearance journeys make **zero public-media API requests** and retain the draft selections.
- Full repository run: **1,932 tests, 1,928 passed, four failed**. All four failing cases subsequently pass unchanged or with the authorized mobile helper fix: public navigation/visitor rerun **4/4**, mobile T10 and Overview comparison rerun **2/2** (Overview covers 390, 1440 and 1920). A later run was stopped when the entry implementation changed; it is not claimed as a completed green run. Final-head hosted test shards are reported separately in the PR.
- Combined candidates: dashboard test/source head `f1a0b9c68a31b2a3b5bf12981b9b2a9c2f2e5351`, Homepage `d560c59313fea2e74980eeab9cf7432880182da0`, Social `b931c927b3b6c71806f1749f0df816af5e2b9612`. Integration head `b71abe6c34930cc83fa3154ba737e7b12f9ec1d7`, tree `927e1b4cc09869c2b0eb3a7a429dc8daaf3c9df3`: **120/120 route cases pass**, **504 inspected states**, **zero critical/serious axe violations** using all WCAG 2.1 A/AA tags, **zero browser console errors, failed requests or geometry failures**, and **24 protected-entry probes pass**. Combined type-check/lint/build pass (129 warnings, zero errors), access/retirement tests **49/49**, and the strengthened single-workspace assertion **7/7**.

The final independent receipt and combined-tree receipt distinguish code provenance and all failures. The final gate includes `wcag2a`, `wcag2aa`, `wcag21a` and `wcag21aa`; the earlier independent capture explicitly records its original three-tag selection. Final hosted PR-head results are the authority for that head. Native Playwright Chromium, Firefox and WebKit were installed and launched. Firefox needs host user namespaces in this Cloud environment; WebKit uses user-local shared libraries. Full repository playback tests use the installed H.264-capable `/usr/bin/chromium`. Wrangler 4.175.0 uses a workspace-local `XDG_CONFIG_HOME` because the home directory is read-only; the unchanged navigation and visitor rerun passed 4/4 after this environment repair.

The six attached screenshots show Brand Studio Overview with charts, Operations Studio and Account at both requested widths, using synthetic data. No real customer data or shared credentials were used.

## Coordination and remaining limits

Homepage #506 owns Contact and Social #507 owns the exact public Social entry. Their candidate changes exist only in the disposable integration checkout; this PR remains based on canonical main. The exact protected Social catch-all and write behavior remain under their existing gates.

This browse-only integration harness intentionally has no Mux signing configuration. Social therefore logs its existing `SHORT_FORM_PLAYBACK_UNAVAILABLE` fallback from `getPublicBrandShortFormCandidates` through `social.public.preview`, and renders its unavailable state. This is separate from browser console/request failures; signed Story playback and a populated Story catalogue are not verified by this harness. Social’s own candidate evidence documents its dedicated configured fixture.

The existing Verify `workflow_dispatch` mechanism is running on the isolated `work/tngo-dashboards-visual-e2e-integration-check` ref, with no new PR. Its exact source is integration head `b71abe6c34930cc83fa3154ba737e7b12f9ec1d7`, tree `927e1b4cc09869c2b0eb3a7a429dc8daaf3c9df3`: [hosted integration run 50429973827](https://github.com/TNGO-TV/tngo-tv/actions/runs/50429973827). The promotion job requires a push to main, and deployment workflow branch filters do not match this ref. No workflow trigger, permission or deployment configuration was changed. The PR body records this run’s final status separately from exact PR-head hosted Verify.

Store/Zin.Zan click attribution and production load capacity remain unverified. Reporting displays unavailable data honestly. Live checkout, publication and deployment are outside this acceptance run.
