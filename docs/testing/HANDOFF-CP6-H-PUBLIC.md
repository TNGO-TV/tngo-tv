# CP6-H-PUBLIC — manufacturer directory states and brand navigation

Started clean at `b721dff` on `codex/tngo-public-experience` in `/srv/ammosync/workspaces/tngo-public-experience`. This handoff belongs to the checkpoint commit; source is local only. No deployment or production writes.

## Completed

PUB-07: the manufacturer directory displayed “No matches” and Clear search alongside both catalogue outages and confirmed empty catalogues. Render the search component only when channels exist. Outages retain Retry directory; confirmed empty catalogues retain Return to Watch. Populated directory cards, official disclosures and search remain intact. Only `app/manufacturers/page.tsx` changes application behavior; the shared DiscoveryFilter is untouched.

Six tests added to `tests/public-page-states.test.mjs` cover directory outage, empty and populated states; eligible dynamic brand composition/metadata/anchor targets and unknown slugs; service rejection propagation (not a false 404); and switcher current-page/directory recovery links. Two tests failed against the baseline; all 12 focused tests pass after the fix.

The brand-page tests establish composition and propagation to framework error handling, not rendered hosted error UI. Catalogue responses are fixtures; social/contact children are substituted. Search hydration, live eligibility, hosted navigation, actual enquiries and physical devices are not newly accepted. Existing CP2 and CP6-D/E/F/G evidence is reused with its original limits. Existing disclosure/database tests remain unchanged and pass in the full suite.

## Validation and integration

`node scripts/cloud-verify.mjs` passed Site identity, type-check, lint, production build and all 277 tests. Evidence, provenance and source/log hashes: `evidence/CP6-H-PUBLIC-validation.json`. Focused command: `node --test tests/public-page-states.test.mjs`.

Changed files: the directory page, existing public-page-state test, this handoff, checkpoint register, owned public route CSV and validation JSON. No shared schema/API/auth/global navigation, dependency, lockfile, migration or hosting changes. Central Command integrates this checkpoint after `b721dff` and the earlier public checkpoints; implementation owners do not publish.

Fresh Sites metadata reports active status and latest version 78. This does not verify which public commits are live or establish hosted route acceptance. Historical CLI HTTP 403/error 1010 limitations remain; no access-policy change was attempted.

## Remaining and next task

Central retains shared header/footer optional-section links, integrated release and hosted verification. Operations/Central retain official-library caption contract decisions. Real Stream, physical Safari/Chrome/TV, actual enquiry processing and approved help/policy content remain open. Hardy's special page was not changed or newly accepted by these dynamic-brand tests. Preserve private imports, test-only Stripe and publication approval boundaries.

Continue TNGO Public Experience in `/srv/ammosync/workspaces/tngo-public-experience` on `codex/tngo-public-experience`. Read ownership, AGENTS, CHECKPOINTS and this handoff; inspect Git status. Complete one bounded Hardy collection-navigation checkpoint: check hero/journey anchor destinations during library loading, empty, failure and populated states; reuse existing player evidence; fix only confirmed public presentation defects. Coordinate shared/API concerns through a handoff for Central. Run focused checks and the full verifier for application changes, save evidence and a local checkpoint commit, then stop. Do not deploy or send enquiries.
