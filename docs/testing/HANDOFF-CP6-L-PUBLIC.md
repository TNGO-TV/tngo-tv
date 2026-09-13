# CP6-L-PUBLIC — Serialized sitemap/robots readiness

Started clean at `1dc2262` on `codex/tngo-public-experience`. First of three checkpoints explicitly authorized in this task. This handoff belongs to its local checkpoint commit; no deployment or production writes.

## Completed and evidence

No application defect reproduced. Two added cases exercise the installed Vinext metadata response handler against actual `app/sitemap.ts` and `app/robots.ts` exports: XML/text content types, revalidation header, canonical public URLs, deduplication, private workflow exclusions, empty inventory, and failure of either eligibility service. Existing SQLite brand/course publication-gate evidence is retained without changing Academy rules.

All seven cases in `node --test tests/sitemap.integration.test.mjs` pass; focused ESLint passes. An initial test-only variable-name lint failure was corrected. `evidence/CP6-L-PUBLIC-validation.json` records provenance and hashes. CP6-K's full 280-test verifier is reused because application source is unchanged. No full HTTP server, hosted response, physical device or provider acceptance is claimed. Robots exclusions do not enforce authorization.

Changed files: sitemap integration test, route coverage CSV, checkpoint register, validation JSON and this handoff. No application/shared API/schema/navigation/auth, migration, dependency or hosting changes. Site metadata remains active/latest version 78, which does not identify live source commits.

## Next checkpoint

CP6-M-PUBLIC: complete public page metadata consistency. Inspect and fix missing canonical destinations on homepage, Watch, Creators and Shooting Sports using page-owned exports; verify serialized head metadata with the installed framework and preserve root review noindex. Keep global layout and Academy metadata unchanged. Run focused checks/full verifier for source changes, save evidence and a separate commit/handoff, then proceed to CP6-N under the owner's three-checkpoint authorization.

Central Command owns integration/publication. Existing caption, real Stream/device, hosted, enquiry delivery, optional shared navigation and approved policy-content boundaries remain open.
