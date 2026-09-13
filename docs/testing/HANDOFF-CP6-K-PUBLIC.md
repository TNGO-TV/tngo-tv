# CP6-K-PUBLIC — Official-library empty and recovery states

Started clean at `dfc5264` on `codex/tngo-public-experience` in the assigned Public Experience worktree. This handoff belongs to the checkpoint commit. Local changes only; no deployment, production writes, enquiries or provider changes.

## Completed

PUB-10: An empty or image-only official catalogue showed “No matching films” and unusable search/reset controls. The library now states “No published films are available yet.” with a status role and only offers film filters when videos exist. Existing photographs, pending-film labels and real no-match recovery remain intact. Only `app/manufacturers/official-media-library.tsx` changes application behavior.

Extended `scripts/acceptance/hardy-navigation.mjs` to cover empty/image-only catalogues, retained photographs, failure → retry loading → empty response, and distinct search-no-match recovery. All 38 checks pass at 1440/390px; 8 failed on baseline with the same harness. Existing Hardy links, keyboard jumps, section filters and overflow checks pass.

## Evidence and validation

`node scripts/cloud-verify.mjs` passed Site identity, type-check, lint, production build and all 280 tests. Reports and hashes: `evidence/CP6-K-PUBLIC-{before,after,validation}.json`.

Reproduce browser checks with `TNGO_PLAYWRIGHT_MODULE=/tmp/tngo-browser-acceptance/node_modules/playwright/index.mjs node scripts/acceptance/hardy-navigation.mjs /tmp/CP6-K-after.json` in this environment; use an installed Playwright module elsewhere. Optional `TNGO_NAVIGATION_BASELINE=dfc5264` loads local baseline source. The runtime was already installed outside the checkout; no dependencies/lockfile changed.

Evidence uses actual Hardy page/library/CSS with intercepted fixture catalogue and substituted Link/contact/social shell. No hosted, physical-device, inbox, Stream or media playback acceptance is claimed. Reuse CP6-D/I player evidence with its original limits, including CP6-I's first-run focus-return failure and passing repeat. The same library is used on Watch and generic brand pages; those route compositions retain existing evidence, not fresh browser acceptance here.

Changed files: library component, existing browser harness, route CSV, checkpoint register, this handoff and three evidence JSON files. No shared API/schema/global navigation/auth, migration, hosting or dependency changes. Fresh Sites metadata reports active/latest version 78; it does not establish which commits are live.

## Integration and next task

Central Command integrates this commit after `dfc5264` and owns publication. Open boundaries remain optional-section shared navigation, library captions, physical devices/Stream, hosted verification, enquiry delivery and approved help/policy content. Preserve private imports and test-only Stripe.

Continuation prompt: Continue TNGO Public Experience in its assigned worktree. Read ownership, AGENTS, CHECKPOINTS and this handoff; inspect current Git state and Site. Complete one bounded public sitemap/robots candidate-readiness checkpoint: reconcile serialized metadata, canonical public destinations and private exclusions against the owned route register. Reuse existing sitemap integration and eligibility evidence; keep Academy eligibility and shared global layout contracts with their owners/Central. Fix only confirmed owned defects, run focused checks and full verifier for application changes, save evidence/handoff and a local commit, then stop. Do not deploy or send enquiries.
