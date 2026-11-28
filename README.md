# TNGO TV

TNGO publishes independent firearms media, Academy courses, news and official brand channels at [tngo.tv](https://tngo.tv). The application uses React, vinext and a Cloudflare Worker. D1 stores application records, and R2 holds private media and course objects.

## Install and verify

Use Node.js 22.23.4 or later on Linux. Run the following from the repository root.

```sh
npm run install:ci
node scripts/cloud-verify.mjs
```

Verification type-checks the project, runs ESLint, builds the Worker and executes every test. Use `npm run dev` for local development and `npm run format -- <files>` for files in your lane. SQL migrations live in `drizzle/` and the journal is in `drizzle/meta/`.

## Release

Open a slice PR against `claude/integrate-lanes-20261009`. Include the final 15 lines of full verification and the affected routes. Claude reviews and merges. Each merge triggers the production deployment to [tngo.tv](https://tngo.tv). After merge, check changed routes at 390, 1440 and 1920 pixels for successful responses, missing assets, console errors and horizontal overflow.
