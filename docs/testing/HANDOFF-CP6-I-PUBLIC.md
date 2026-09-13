# CP6-I-PUBLIC — Hardy collection navigation

Started clean at `941b77c` on `codex/tngo-public-experience` in `/srv/ammosync/workspaces/tngo-public-experience`. This handoff belongs to the checkpoint commit. All work is local; no deployment, provider changes, messages, enquiries or production writes.

## Completed

PUB-08: Hardy's static hero/journey links targeted collection sections absent during loading, failure, empty catalogue or filtering. The hero now points to permanent `#hardy-films`. The journey is rendered by the official library, using its currently visible sections; Contact Hardy remains available. Existing collection IDs, labels, order and styling are retained. Pending films still form valid collection destinations.

Behavior changes are limited to `app/manufacturers/hardy-rifles/page.tsx` and the owned public `OfficialMediaLibrary` component. The optional `showHardyJourney` prop defaults false and is enabled only by the Hardy page; Watch and other brands do not opt in. No API/schema/auth/global navigation/style, migration, lockfile, dependency or hosting changes. The static Hardy provenance test now checks collection labels in their new source location.

## Evidence

`scripts/acceptance/hardy-navigation.mjs` exercises the actual Hardy page/library and CSS with fixture catalogue responses at 1440px and 390px. It checks hero/journey targets in loading, failure, empty, populated, no-match and section-filter states; restored links; keyboard collection scrolling and horizontal overflow. Next Link and contact/social child shells are substituted. No hosted, provider, enquiry, physical device or new playback acceptance is claimed.

The final same-harness comparison loads baseline source read-only from Git: 12 of 22 assertions fail at `941b77c`; all 22 pass on the changed source. Before/after reports and source hashes are in `evidence/CP6-I-PUBLIC-*.json`. The initial scrolling assertion was corrected to wait for smooth scrolling before this final comparison.

The unchanged `public-player.mjs` regression passed 10/11 initially (immediate Escape focus-return assertion failed) and 11/11 on repeat. Both reports are saved. A requestAnimationFrame timing flake is suspected, not proven; player focus code is unchanged. Earlier CP2 and CP6-D/E/F/G/H evidence keeps its existing limitations.

`node scripts/cloud-verify.mjs` passed identity, type-check, lint, production build and all 277 tests. After verification, only the browser harness gained read-only baseline loading; targeted ESLint and final before/after runs checked that harness. Application and test source did not change after the verifier.

Reproduce with `TNGO_PLAYWRIGHT_MODULE=<installed Playwright module> node scripts/acceptance/hardy-navigation.mjs <output.json>`. Add `TNGO_NAVIGATION_BASELINE=941b77c` for the expected failing baseline. Uses existing locked application dependencies and local Chromium; does not contact providers.

## Central integration and next task

Integrate after `941b77c` and preceding public checkpoints. Changed files: two application files, Hardy static test, new acceptance script, owned route CSV, checkpoint register, this handoff and five evidence JSON files. Central owns publication and integrated release verification. Fresh Sites metadata reports active status/latest version 78; this does not establish which public commits are live. Historical CLI HTTP 403/error 1010 limits remain unchanged.

Open boundaries remain shared optional-section header/footer links, official-library caption contracts, real Stream/physical devices, hosted acceptance, actual enquiry delivery and approved help/policy content. Private imports and test-only Stripe remain intact.

Continue TNGO Public Experience in its assigned worktree. Read ownership, AGENTS, CHECKPOINTS and this handoff; inspect Git status. Complete one bounded Shooting Sports/Creators public destination state and navigation checkpoint. Map existing CP2 evidence first; check empty/service-failure/recovery and outgoing local links; fix only reproduced owned presentation defects. Keep Academy, shared navigation, provider activation and publication with their owners. Run focused checks and full verifier for application changes, save evidence/handoff and a local checkpoint commit, then stop.
