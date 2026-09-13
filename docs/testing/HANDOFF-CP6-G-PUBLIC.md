# CP6-G-PUBLIC — homepage/Watch states and new-task handoff

## Completed checkpoint

Started clean at `83027776738ecd3c45b3647fb41b539e2721672b` on `codex/tngo-public-experience`. The owner instructed: finish this checkpoint, then start a new task. This task stops after the checkpoint commit; no new task is created automatically.

Two reproduced presentation defects are fixed locally:

- PUB-06a: Watch could report both a channel-service outage and “This channel is unavailable.” It now reserves the unavailable claim for a completed lookup. Retry retains the requested channel using an encoded query value; featured Watch still offers its explicitly configured clip during a catalogue outage.
- PUB-06b: disabling Watch or Explore in the homepage document left the hero action linked to an absent section. Those hero actions are omitted when their target section is disabled. Original action ordering, styling and play-icon assignment remain unchanged for retained actions.

Only `app/watch/page.tsx` and `app/homepage-view.tsx` change application behavior. Homepage persistence/document schema, eligibility services, global header/styles, auth, Academy and Studio source are untouched.

## Evidence and validation

`tests/public-page-states.test.mjs` adds six cases: selected Watch channel and real library loading markup; outage/retry state; unknown/empty/featured states; homepage supplied-public-edition versus explicit outage fallback; empty news/events and missing-video presentation; disabled hero destinations with preserved retained-action styling. Two tests failed against the starting source and all six pass with the fixes.

These tests load actual TS/TSX page/component source and render it through React server rendering. Service results are fixtures; shared header, age gate, partner slot and photo-credit shell are substituted. This establishes owned page composition, not hydrated full-route acceptance, live data, shared-header behavior or new browser accessibility evidence. Existing `homepage.integration.test.mjs` continues to cover the actual publication/private-draft and asset gates. Its whole-suite checks passed; it was not rewritten or replaced by UI fixtures. Existing CP2 and CP6-D/E/F browser evidence is reused with its original limitations.

`node scripts/cloud-verify.mjs` passed identity, type-check, lint, production build and all 271 tests on the final source. Evidence and hashes: `evidence/CP6-G-PUBLIC-validation.json`. The focused test is reproducible with `node --test tests/public-page-states.test.mjs`. No dependency or lockfile changes.

## Candidate integration for Central Command

Workspace: `/srv/ammosync/workspaces/tngo-public-experience`. Branch: `codex/tngo-public-experience`. The commit containing this handoff is the checkpoint commit. Working tree was clean at start and all checkpoint changes are committed at finish.

Prior Public Experience checkpoint commits, in order:

| Commit | Result |
| --- | --- |
| `3e5bd7c` | Public route/evidence reconciliation |
| `f0a9b7d` | Displayed-title search and malformed deep-link recovery |
| `4e965d3` | Visible contact-consent checked state; mobile evidence |
| `8302777` | Fullscreen action labels and fullscreen keyboard boundary; caption findings |
| This handoff's commit | Watch outage/retry and disabled homepage hero links |

Central Command integrates the compatible public commits and additive register rows with the other owners. Existing CP2 Creators/robots/sitemap changes inherited from the base still require its release reconciliation. No force-push/reset, migration, API contract or competing deployment. This checkpoint adds the test, validation JSON and handoff, and updates the owned route CSV/register alongside the two application files.

Fresh Sites metadata reports active version 77. No deployment, production data writes, provider/billing/access changes, enquiries or messages occurred. Source commits do not establish that the fixes are live.

## Remaining boundaries and next task

- Central owns the integrated release, hosted navigation/sitemap verification and any shared header edits. Shared header Events/top links and footer top links still need a coordinated rule when the corresponding homepage sections are disabled; this checkpoint fixes the two hero destinations only. Do not describe every possible optional-section link as verified.
- Operations/Central must agree official-library caption metadata/access behavior. Homepage VTT parsing/loading passed earlier; transcript accuracy and provider caption inventory remain unaccepted.
- Real Stream, physical Safari/Chrome/TV, actual enquiry processing/delivery, approved help/policy/support content and hosted full-route acceptance remain open. Preserve the prior CLI HTTP 403/error 1010 probe limitation; do not alter access policy to resolve it.
- Academy remains with its owner. Imported content stays private and Stripe test-only. Existing histories and recovery evidence are preserved.

## Copy/paste continuation for the new task

Continue TNGO Public Experience in `/srv/ammosync/workspaces/tngo-public-experience` on `codex/tngo-public-experience`. Read `AGENTS.md`, the three-owner `OWNERSHIP.md`, `docs/testing/CHECKPOINTS.md` and `docs/testing/HANDOFF-CP6-G-PUBLIC.md`; inspect current Git status before changes. Complete one bounded public manufacturer-directory/brand-page empty/error/navigation checkpoint. Map existing tests and reuse unchanged CP2/CP6-D/E/F/G evidence. Use only the assigned worktree and its already installed locked dependencies. Fix confirmed owned presentation defects; prepare shared navigation or API requests for Central Command rather than editing another owner's source. Keep publication, provider/access/billing changes and actual messages/enquiries out of scope. Run focused checks and `node scripts/cloud-verify.mjs` for application changes, save evidence/handoff and a local commit, then stop at that checkpoint.
