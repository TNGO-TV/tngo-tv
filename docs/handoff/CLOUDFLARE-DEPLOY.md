# Deploying tngo.tv: Cloudflare Workers Builds

Owner order, 27 Oct 2026: tngo.tv deploys from **Cloudflare Workers Builds**, not GitHub Actions.
GitHub keeps only **Verify** on pull requests. The GitHub release and Boston deploy workflows are disabled (not deleted).

## Settings for the `tngo-tv` Worker

| Setting | Value |
|---|---|
| Git repository | `TNGO-TV/tngo-tv` |
| Production branch | `claude/integrate-lanes-20261009` |
| Builds for non-production branches | Off (tngo.tv is the only site; no previews) |
| Root directory | `/` (repository root) |
| Build command | `npm run build && node scripts/cloudflare-production-config.mjs dist` |
| Deploy command | `npx wrangler d1 migrations apply tngo-tv --remote --config deploy/cloudflare-production/wrangler.migrations.json && npx wrangler deploy --config dist/server/wrangler.json` |
| API token | Must allow **Workers Scripts: Edit** and **D1: Edit** on the account (D1 is needed for the migrations) |

What the commands do:
- Workers Builds installs the locked dependencies (`package-lock.json`) itself before the build command.
- `npm run build` builds the Worker into `dist/`.
- `scripts/cloudflare-production-config.mjs dist` rewrites `dist/server/wrangler.json` for production:
  - Worker name `tngo-tv`.
  - The production D1 database (`DB`) and R2 bucket (`BUCKET`), plus the `IMAGES` binding.
  - No routes, so the tngo.tv custom domain set in the dashboard is left as it is.
  - `workers_dev: false` and `preview_urls: false`, so no second address appears.
  - It refuses to continue if any of this is wrong.
- The deploy command applies pending D1 migrations first. They are additive; if one fails, nothing is deployed. Then it deploys the Worker.
- Secrets are not touched by the build or the deploy.

## Build variables (Settings → Build → Variables and secrets)

| Name | Purpose |
|---|---|
| `NODE_VERSION` | Node.js for the build. Use the version in `.node-version`. |

`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are provided by Workers Builds; do not add them. The build reads no other variables.

## Runtime variables and secrets (Settings → Variables and Secrets; already set, leave as they are)

`CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `TNGO_CLERK_ENABLED`, `TNGO_CLERK_OWNER_USER_ID`, `TNGO_BOOTSTRAP_OWNER_EMAIL`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_STREAM_API_TOKEN`, `CLOUDFLARE_STREAM_CUSTOMER_CODE`, `CLOUDFLARE_STREAM_WEBHOOK_SECRET`, `GOOGLE_DRIVE_OAUTH_CLIENT_ID`, `GOOGLE_DRIVE_OAUTH_CLIENT_SECRET`, `SOCIAL_DISPATCH_ENABLED`, `STRIPE_TEST_CHECKOUT_ENABLED`, `STRIPE_TEST_SECRET_KEY`, `STRIPE_TEST_WEBHOOK_SECRET`, `TNGO_MEDIA_RECOVERY_TOKEN`, `TNGO_MEDIA_SOURCE_SIGNING_SECRET`, `TNGO_SOCIAL_TOKEN_KEK_V1`, `NOTION_TOKEN`.

Stripe stays in test mode.

## If a deploy is wrong

Cloudflare dashboard → Workers & Pages → **tngo-tv** → Deployments → choose the previous version → **Rollback**.
- Migrations stay applied; they are additive.
- To restore data: D1 → `tngo-tv` → Time Travel.
