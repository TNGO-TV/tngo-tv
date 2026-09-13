# AA13 — Course-cover authoring UI

Clean baseline `5e1ca65`; first of three checkpoints requested in this task. Site metadata reports active/latest version 78. No application fix, deployment or real upload.

**34 passing observations** at 390×900 and 1440×900: four draft roles; in-review/approved/published locks; required file and rights consent; server-rejected 400/403/409/413/503 uploads retaining file, description, rights and course version; successful private fixture preview with parent callback; keyed course switch clearing old inputs; and 401/503 load errors. No uncaught errors or horizontal overflow observed. Final mobile conflict screenshot inspected.

The actual `CourseCoverPanel` runs with the same course key boundary used in Course Studio, supplied props, global/owned CSS bundled by esbuild and synthetic APIs. The repository logo is a fixture file/preview, not fabricated course art or a validated 1920×1080 upload. Invalid dimensions/MIME/size enforcement remains separately evidenced by `tests/academy-covers.integration.test.mjs`; browser `accept` is not a file validator. No R2/provider, real auth, publication or actual save persistence is claimed. Initial harness failures were ambiguous file-input/button selectors and were corrected; no application failure was reproduced.

Harness: `scripts/acceptance/academy-aa13.mjs`, shared isolated runner `academy-panel-fixture.mjs`. Optional `TNGO_PLAYWRIGHT_MODULE` and `TNGO_EVIDENCE_DIR`; Chromium needs process-sandbox escalation here. All external requests are blocked. Full verifier passed identity/typecheck/lint/build and **49 test files**, with 68 existing lint warnings. Final fixture selector change passed focused lint and all browser checks. Evidence and hashes: `evidence/AA13/`.

No shared helpers/contracts, migrations, dependencies, hosting/provider settings or other-owner changes. Hosted authoring, real media delivery and human rights acceptance remain open. Next AA14: private media submission controls, destination/file/rights retention, reservation errors and retry identity. Follow with AA15 review/recovery controls; both remain isolated from real transfers and publication.
