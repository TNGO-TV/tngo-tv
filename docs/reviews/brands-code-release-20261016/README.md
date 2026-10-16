# Brands code-only release preparation — NOT executed / operational review required

Visual candidate remains dbb51c56f6a6bceb67436d3cefbc5450c3ab627c, app16a4d0352a5bc22ce31bac027bdb7a8bbb824c89. This separate operational candidate adds only the manual release workflow, read-only production Brands acceptance script and this note. No application changes. No deployment.

## Current baseline evidence
Public GET https://tngo.tv/brands/hardy-rifles at2026-10-16T22:23:16Z:200, older renderer (no brandBaselineChannel). CSP/HSTS/nosniff/frame/referrer headers present. No public source SHA/Worker version marker found. This DOES NOT establish current Worker ID.
Command authenticated historical run38824519037/job116728711477:source3b5517f70818b7ec4ddac7b8a074a0395cf0c72f,Workerfec378f6-f2d0-4738-aa97-822718dae707,previousc55b3938-bd42-47ad-ae21-bd00017fb57a; backup/srv/tngo/backups/release-20261015T235524Z. Current authenticated deployment inventory still required. Never assume historical version current.
GitHub candidate diff from3b5517 contains only app/brands/**, two manufacturer Brands UI components, public/brands/ui/** and review docs. No migrations/dependencies or Home/Academy source changes.

## Prepared mechanism
.github/workflows/release-brands-code.yml is workflow_dispatch ONLY. Pushing this review branch does not release. Command must make the workflow available through reviewed integration/default-branch procedure; manual workflows may require default-branch registration. Do NOT push existing integration branch as a shortcut: inherited test workflow automatically deploys on that branch.
Inputs exactsource_sha,expected_worker_version,independent receiptURL. Require exact checkout,successful verify check for exactSHA,allowlisted source diff. Review receipt contents require actual independent human/Command verification, not merely passing a URL.
Retains established Boston database+source backup, SQLite restore comparison, checksums verified on Boston, TimeTravel bookmark. No migration apply or database mutation. Current backup host/secret access is evaluated only when Command runs the job; no credential probing occurred.
Retains dependency audit (requires valid metadata, blocks critical), response-header inventory, broad public-route regression baseline, and new placeholder-specific12viewport Brands journey checks. Does not run old player playback check.
Builds production config with existing DB/BUCKET/IMAGES identities; removes generated plaintext vars and uses installed Wrangler keep_vars support to preserve live vars.
Before deploy authenticated inventory must match explicit expectedWorkerID and one100percent active version. Uploadnewversion/switch100percent. Failure/cancellation after switch attempt rolls back exactcapturedpreviousWorker. No DB rollback needed because no migration applied.
Records nonsecret logs/screenshots viaActionsartifact; no database export in broadly accessible artifact.
No News/analytics/secrets/schedules/Mux/domain changes. No extra Site.

## Remaining operational requirements, not design gaps
1.Command authenticate current Worker version and associated source before selecting expectedWorkerID. If differentfromhistorical3b551 baseline, rebase only Brands delta on actual live source and renew affected review; never overwrite unrelated production.
2.Compare current live binding/compatibility metadata with generated production config before upload. keep_vars preserves variables, not every nonvariable Worker binding; unknownlivebindings must be retained explicitly or abort. This preparation does NOT independently prove current Cloudflare configuration.
3.Independent operational review of new workflow, actual Home PASS for visual candidate, full exactsource verify check. Current review branch previously had noGitHubverify check; cloud build/render evidence is separate.
4.Existing hosted CLOUDFLARE_API_TOKEN/BOSTON_SSH_KEY must be available toCommand's release runner. No local credentials needed.
5.The final code release source includes operational files, so its exactSHA is distinct fromvisualSHA although application files areidentical. Record both. Command alone invokes release.

## Follow
Explicitly disabled approval-preview control was introduced by Brands template implementation to avoid fake persistence. Upstream common manufacturer UI provided a More from brand link; it did not supply a real account/channel Follow contract for this layout. SavedWIP docs/reviews/brands-visual-20261016/follow-wip.json is unfinished, excluded; no live migration. It remains a disclosed unavailable function, not successfulFollow and not a dependency for template code deployment. No Odoo scope.

## Verification of preparation
YAML parsed and everyrun shell block bash-n checked. Newbrowser script node--check passed. Static assertions confirm no migrationsapply,NOTION_TOKEN,POSTHOG_PROJECT_KEY in prepared workflow. No production credentials used, no backup/job/release executed. Production journey script intentionally not run against oldrenderer expectingnewlayout. Requires independent operational review before use.
