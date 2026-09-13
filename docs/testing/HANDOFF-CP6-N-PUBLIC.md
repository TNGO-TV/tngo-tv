# CP6-N-PUBLIC — Brand error/not-found recovery

Started clean at `21de4e7` on `codex/tngo-public-experience`. Third of three checkpoints explicitly authorized in this task. This handoff belongs to its local checkpoint commit. No deployment, production writes, enquiries or provider changes.

## Completed

PUB-12: installed framework route inspection confirmed no custom error/not-found recovery for manufacturer pages. Added `app/manufacturers/error.tsx` and `not-found.tsx` with narrowly scoped `brand-recovery.css`. Temporary errors offer a full-document “Retry page” and Brands/Watch destinations. Missing channels have a distinct unavailable message and those public destinations. No error payload, stack or private detail is displayed. Full-document retry preserves the current URL and re-requests server content; it cannot guarantee provider recovery.

The installed route graph registers both boundaries for the directory, generic brand and Hardy routes, without altering Academy boundaries. Existing service tests retain outage propagation versus genuine not-found behavior. Global/root layout failures are outside this local boundary.

## Validation

`node --test tests/public-page-states.test.mjs`: baseline 19 pass/1 fail (missing route recovery); final 21 pass/0 fail, including an added rendered recovery case. `node scripts/cloud-verify.mjs` passed identity, type-check, lint, production build and all 288 tests.

`scripts/acceptance/brand-recovery.mjs`: 26/26 isolated Chromium checks at 1440/390px, with 200% root text, visible keyboard focus, same-URL retry and usable destinations. Existing `/tmp/tngo-browser-acceptance` runtime was selected with `TNGO_PLAYWRIGHT_MODULE`; no dependency changes. Both mobile enlarged-text screenshots were visually inspected.

Evidence: `evidence/CP6-N-PUBLIC-browser.json`, `evidence/CP6-N-PUBLIC-validation.json`, and `evidence/CP6-N-PUBLIC/`. Browser checks render actual components/CSS in a local harness; route registration is separate framework inspection. No full framework HTTP failure-injection, hosted status/HTML, physical-device or provider acceptance is claimed.

Changed files: two recovery components, owned CSS, browser harness, public-page tests, route CSV, checkpoint register, evidence reports/screenshots and this handoff. No shared API/schema/global layout/navigation/auth, migration, hosting or dependency changes.

## Three-checkpoint integration handoff

Central Command should integrate, in order after `1dc2262`:

1. `ac3484e` — CP6-L: serialized sitemap/robots acceptance (no application change).
2. `21de4e7` — CP6-M: page canonical metadata and Watch title/description.
3. This CP6-N commit — brand error/not-found recovery.

The final full verifier covers all three checkpoints. No publication occurred. Latest Site metadata observed during this task was active/version 78; it does not establish which source commits are live. Existing optional shared navigation, approved policy/help content, library captions, real Stream/physical-device, hosted route verification and enquiry-delivery boundaries remain open. Root and Worker review noindex remain enabled; imports stay private and Stripe test-only.

## Next task

Continue TNGO Public Experience in its assigned worktree. Read ownership, AGENTS, CHECKPOINTS and this handoff; inspect Git and Site state. Prepare one bounded Central integration-readiness package: reconcile the public commit chain, changed-file/shared-surface list and owned route evidence against the latest Central candidate. Reuse passing evidence with source hashes; list exact hosted smoke checks and remaining owner decisions without representing local fixtures as live acceptance. Do not alter other owners' workspaces, deploy, activate providers or send enquiries. Save a concise evidence/handoff commit and stop unless the owner explicitly authorizes more checkpoints.
