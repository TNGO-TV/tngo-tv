# TNGO TV

TNGO publishes independent firearms media, Academy courses, news and official brand channels at [tngo.tv](https://tngo.tv). The application uses React, vinext and a Cloudflare Worker. D1 stores application records, and R2 holds private media and course objects.

## Install and verify

Use Node.js `22.23.4` or later on Linux (matching `package.json` `engines.node`). Run the following from the repository root.

```sh
npm run install:ci
node scripts/cloud-verify.mjs
```

Verification type-checks the project, runs ESLint, builds the Worker and executes every test. Use `npm run dev` for local development and `npm run format -- <files>` for files in your lane. Member authentication uses **Trigger** (historical Clerk notes remain archived for legacy context only). SQL migrations live in `drizzle/` and are journaled in order in `drizzle/meta/_journal.json`; keep migrations additive and never edit applied SQL.

## Release

Open a slice PR against `main` (historical branch `claude/integrate-lanes-20261009` is retired). Include the final 15 lines of verification and the affected routes. Merge only after a green `Verify TNGO` run for the PR's head commit; the `promote` job fast-forwards `release/tngo-tv` (which Cloudflare Workers Builds deploys to [tngo.tv](https://tngo.tv)) only after all checks, shards, browser checks, and release gates pass. Never push to `release/tngo-tv` by hand. After merge, check changed routes at 390, 1440 and 1920 pixels for HTTP 200 responses, missing assets, console errors and horizontal overflow.
