# Deploying tngo.tv: Cloudflare Workers Builds

Owner order, 27 Oct 2026: tngo.tv deploys from **Cloudflare Workers Builds**, not GitHub Actions.
The GitHub release and Boston deploy workflows are disabled (not deleted).

**Release gate (8 Dec 2026).** Workers Builds builds `release/tngo-tv`, not the live branch.
Merges land on `main` (historical integration branch: `claude/integrate-lanes-20261009`); the Verify workflow runs on that push
(checks, four test shards, browser check of every page) and its `promote` job fast-forwards
`release/tngo-tv` to the commit only when all of it passed. Until then tngo.tv keeps the
previous release. Before this, every merge deployed whether or not tests passed, and on
6–7 Dec 28 PRs deployed while GitHub Actions could not run at all.

## Settings for the `tngo-tv` Worker

| Setting                            | Value                                                                                                                                                                        |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Git repository                     | `TNGO-TV/tngo-tv`                                                                                                                                                            |
| Production branch                  | `release/tngo-tv` (moved only by Verify's `promote` job)                                                                                                                     |
| Builds for non-production branches | Off (tngo.tv is the only site; no previews)                                                                                                                                  |
| Root directory                     | `/` (repository root)                                                                                                                                                        |
| Build command                      | `npm run build && node scripts/cloudflare-production-config.mjs dist`                                                                                                        |
| Deploy command                     | `npx wrangler d1 migrations apply tngo-tv --remote --config deploy/cloudflare-production/wrangler.migrations.json && npx wrangler deploy --config dist/server/wrangler.json` |
| API token                          | Must allow **Workers Scripts: Edit** and **D1: Edit** on the account (D1 is needed for the migrations)                                                                       |

What the commands do:

- Workers Builds installs the locked dependencies (`package-lock.json`) itself before the build command.
- `npm run build` builds the Worker into `dist/`.
- `scripts/cloudflare-production-config.mjs dist` rewrites `dist/server/wrangler.json` for production:
  - Worker name `tngo-tv`.
  - The production D1 database (`DB`) and R2 bucket (`BUCKET`), plus the `IMAGES` binding.
  - No routes, so the tngo.tv custom domain set in the dashboard is left as it is.
  - `workers_dev: false` and `preview_urls: false`, so no second address appears.
  - It refuses to continue if any of this is wrong.
- **D1 migration gate (`scripts/security/d1-release-gate.mjs`):** Worker deploys require dated, environment-specific D1 migration proof bound to the exact release commit independently of Durable Object migrations. Pre-`0250` schema states, missing/stale proofs, and known broken mirror commits are blocked.
- The deploy command applies pending D1 migrations first. Additive migrations keep previous and proposed Worker versions compatible; if one fails, nothing is deployed. Non-additive contact scrubs and table rebuilds (such as `0247_zero_pii_operational_guard.sql` and `0248_trigger_billing_identity.sql`) are classified separately and must never be treated as reversible by code rollback.
- Secrets are not touched by the build or the deploy.

## Build variables (Settings → Build → Variables and secrets)

| Name           | Purpose                                                                    |
| -------------- | -------------------------------------------------------------------------- |
| `NODE_VERSION` | Node.js for the build. Use `22.23.4` (matching `package.json` / `.nvmrc`). |

`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are provided by Workers Builds; do not add them. The build reads no other variables.

## Runtime variables and secrets (Settings → Variables and Secrets; already set, leave as they are)

Current sign-in uses Trigger (`TRIGGER_CUSTOMER_ISSUER`, `TRIGGER_CUSTOMER_CLIENT_ID`, `TRIGGER_CUSTOMER_ORG_ID`, `TRIGGER_SESSION_SECRET`, `TRIGGER_ACCOUNT_API_*`, `TNGO_VAULT_URL`, `TNGO_VAULT_INGEST_TOKEN`) alongside media, billing, and studio bindings (`MUX_SIGNING_KEY_ID`, `MUX_SIGNING_PRIVATE_KEY`, `MUX_TOKEN_ID`, `MUX_TOKEN_SECRET`, `MUX_WEBHOOK_SECRET`, `SOCIAL_DISPATCH_ENABLED`, `STRIPE_TEST_CHECKOUT_ENABLED`, `STRIPE_TEST_SECRET_KEY`, `STRIPE_TEST_WEBHOOK_SECRET`, `TNGO_MEDIA_RECOVERY_TOKEN`, `TNGO_MEDIA_SOURCE_SIGNING_SECRET`, `TNGO_SOCIAL_TOKEN_KEK_V1`, `NOTION_TOKEN`). Historical Clerk bindings (`CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `TNGO_CLERK_ENABLED`, `TNGO_CLERK_OWNER_USER_ID`, `TNGO_BOOTSTRAP_OWNER_EMAIL`) remain legacy-only and are not active for member sign-in.

Stripe stays on test keys.

## If a deploy is wrong (rollback boundary & forward recovery)

Cloudflare dashboard → Workers & Pages → **tngo-tv** → Deployments → choose the previous version → **Rollback**.

- **Reverting Worker code does not revert D1 storage.** Additive migrations stay applied and remain readable by the previous Worker version.
- **Stop point for non-additive migrations (`0247` / `0248` and any future table rebuild or contact scrub):** Once a non-additive scrub or rebuild has been applied, do NOT attempt to reconstruct erased contacts or roll back across the scrub boundary. Verify both previous and proposed readers tolerate blank contacts, validate `PRAGMA integrity_check` and `PRAGMA foreign_key_check`, and use forward recovery or D1 Time Travel (reapplying post-snapshot erasures/revocations per `ops/d1-backup/worker.mjs`) when storage recovery is required.
- Dual rollback controls require both Worker version rollback readiness and verified D1 storage continuity proof before promotion.

## Reviewed hardening settings (not configured by development)

- `TURNSTILE_SECRET_KEY` is required for protected forms on `tngo.tv` and
  `shop.tngo.tv`; an absent key now fails closed with HTTP 503. Configure the
  matching public `NEXT_PUBLIC_TURNSTILE_SITE_KEY` through the approved build path.
- `NOTION_TOKEN`, `POSTHOG_PROJECT_KEY`, and historical `CLERK_WEBHOOK_SECRET` remain separately
  owned bindings. Declarations do not activate providers or analytics.
- Expiring owner recovery settings are `TNGO_BACKUP_ENABLED`,
  `TNGO_BACKUP_SHA256`, `TNGO_BACKUP_UNTIL`; leave them disabled unless explicitly
  conducting the authorized recovery export.
- The independent encrypted backup workflow uses a separate GitHub `backups`
  environment, not Worker secrets. Required names, activation and key custody are
  in [D1 backups](../security/d1-backups.md). It does not re-enable a deploy job.
- Proposed edge controls are in [edge rate limits](../security/edge-rate-limits.md).
  The release owner applies them; this PR does not change live WAF settings.
