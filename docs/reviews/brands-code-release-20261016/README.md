# Executable Brands release preflight — supersedes initial0e7aed preparation

Application files remain IDENTICAL to independently visually passed dbb51c56f6a6bceb67436d3cefbc5450c3ab627c (application16a4d0352a5bc22ce31bac027bdb7a8bbb824c89). Follow WIP excluded. No release executed.

## Modes
Manual workflow_dispatch only. preflight_only defaults TRUE.
Preflight mode: authenticated read-only Worker inventory; exact pinned source checkout; npm install:ci + scripts/cloud-verify.mjs directly (no absent check-run prerequisite); production-config generation and authenticated binding/compatibility comparison; dependency audit. No upload/switch, DB export/migration or News/analytics/public-page traversal.
Release mode: explicit FALSE, exact independent PASS receipt URL and expected current WorkerID required. Same checks, established Boston backup/restore/checksums/bookmark, upload, fresh authenticated config+version comparison immediately before switch, then12viewport actual public Brands journeys plus broad before/after public regression check. Failure/cancellation after switch attempt rolls back captured previousWorker. No pending migrations, secrets/schedules/News/analytics/Mux/domain changes.

## Authenticated comparison implementation
scripts/acceptance/brands-release-preflight.mjs uses hosted CLOUDFLARE_API_TOKEN only in memory; Cloudflare GET accounts/deployments/settings/version. Requires oneaccount, oneactive100percent version; optional/requiredrelease expectedversion.
Emits ONLY account/Worker/deployment/version IDs, SHA-shaped sourcehint from version annotation (not proof absent exactfullSHA), compatibilitydate/flags, bindingnames/types and D1/R2 targetIDs. Never prints/serializes secret or plaintext values.
Generated DB/R2/IMAGES/assets binding metadata must exactly match authenticated live metadata. Unknownlivebindings or unsupported generated bindingtypes abort. Compatibilitydate/flags must match. Generatedvars mustempty and keep_vars true. Drift between initialinventory and immediatelybeforeswitch aborts. Read-only job can safely expose exact mismatch without showing values.
Sourcehint may be12chars only. Command must reconcile it with authenticated historical run/source evidence before choosing release base; no invented fullSHA.
6isolated testsPASS: matching config/redaction; DBtarget mismatch; unknownbinding; flags drift; version drift; ambiguousaccount. YAMLparsed/allbashsyntaxPASS, JSsyntaxPASS. No productiontoken used here, no workflow run.

## Command registration/dispatch
Command confirmed nativeGitHubActionsUIaccess. Supported GitHubconnector can create workflow-only branch/PR and merge afteroperationalreview. Worker DOES NOT register/merge.
Register ONLY .github/workflows/release-brands-code.yml ondefaultmain through reviewedworkflow-onlycommit/PR. It checks out supplied immutable operational sourceSHA, which includes scripts; registration does not need applicationfiles. Review defaultmain triggers before mutation. Neveruseintegrationpush because inheritedtestworkflowdeploys.
Afterregistration nativeActions→ReviewedBrands code-onlyproductionrelease→Runworkflow, preflight_onlyTRUE, source_sha=exactoperationalcandidate; expectedWorkerVersion mayempty, reviewURLmayempty. Inspectsafeinventory+verificationlogs. Once independentoperationalPASS/configbaseconfirmed, CommandrunFALSE with exactsourceSHA/expectedWorker/reviewreceipt.
Cloudshell gh absent; GH_TOKEN/GITHUB_TOKEN/CLOUDFLARE_API_TOKEN presenceFALSE. Connector doesnotexposeworkflow_dispatch. No credentialworkaround or tokenretrievalneeded.

Visualsource dbb staysunchanged. This operationalcandidate needs renewedscopedreview; no selfPASS. Preserveexistingbackuprequirements. CurrentlivepublicHardyolderrenderer; currentWorkerinventory awaitsCommand'ssafeauthenticatedpreflight, not a fictitiousliveSHA.
