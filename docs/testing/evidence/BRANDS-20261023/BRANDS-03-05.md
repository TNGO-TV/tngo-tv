# BRANDS-03 / BRANDS-05 correction evidence

## Phone banner geometry

Reference: [POF USA Phone, 94:2665](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=94-2665), read with design context and screenshot on 24 October 2026; `docs/specs/brand-page.md` sections 1–2.

The native Channel banner is 390×693 in Figma, with Channel info at local y=563 and 20px left/bottom inset. The responsive implementation retains the exact 9:16 ratio (390×693.333 before browser subpixel rounding) for every media state. The identity stays positioned within the lower banner. Missing portraits use the authentic logo centered on dark, never the landscape still; missing logos do not invent artwork. Desktop/tablet/TV remain 16:9.

The earlier viewport tests checked image selection and logo centering but did not assert the fallback container's height or the identity's position. That gap is corrected: `brands-banner-browser.mjs` now asserts actual banner/picture height, identity containment and bottom inset for all 56 combinations (eight landscape/portrait/logo states × seven viewport widths). `brands-browser.mjs` also asserts banner geometry and lower identity placement on each built brand page. `geometry-390-summary.json` records all eight 390px states; full geometry/request evidence is in `banner-regression/viewport-results.json`.

The two changed isolated phone captures contain only the existing authentic POF logo. Neutral geometry probes remain uncaptured and unpublished. Real public screenshots use repository identities/logos with empty media rows hidden, not seeded media.

## Processing-health timestamp regression

The push verification on f9f0c1 failed at `tests/processing-health-ui.test.mjs:172`, although the PR-event verification passed. The failed log contains `dateTime="2026-10-24T00:15:27.999Z"`, the expected busy notice, and unchanged displayed counts 4/2/1/3. The broad HTML `/999/` assertion matched timestamp metadata; this was not evidence of an application failure.

The rejection assertion now inspects status messages, and the displayed totals are independently asserted equal to the authoritative response. A separate deterministic regression injects a page-local Date clock at `2026-10-24T00:00:00.999Z`, verifies that this timestamp is present in rendered HTML, then checks that a 409 receipt containing 999 in every outcome cannot become a success notice or replace totals, before or after the authoritative reload. No global clock mutation, application change, ignored test or weakened retry is involved.

The validation report must identify both push and pull-request workflow runs for the final head. The connector's `fetch_commit_workflow_runs` only returns PR-event runs; use the read-only workflow-runs collection filtered by exact head SHA to inspect both.

## Held

Hosted withdrawal, populated Figma acceptance, real-media performance and provider acceptance remain held. Existing access denials are not retried or routed around. No workflow changes/dispatch, credentials, live media, production actions, merges or base/main pushes are part of this correction. BRANDS-04's reviewed generic logo-derivative path is unchanged.
