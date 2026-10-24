# Academy App read-adapter evidence

Source commit: `04d6e70f14cc7e3b82761d47686837eadde5d1c8`, continuing draft PR #36 on `codex/academy`. The fetched integration base was `c0b6ec7fcee518d34e7b5c7cdce2ac2798f3904e`, already an ancestor. No merge or base-branch push was needed.

The change adds authenticated `GET /api/academy/learner/courses` and public `GET /api/academy/courses/:courseId`. Exact schemas, bounds, error contracts, existing preview endpoints and native-module prerequisites are in [the App contract](../../../integrations/academy-app-read-contracts.md). Both routes delegate to existing Odoo services. No authentication, persistence, entitlement policy, UI or provider configuration changed.

`verification.json` records the runtime, source hashes, command results and built local HTTP responses. Compressed logs retain the complete local verification, lint and contract-test output; `npm-test.log.gz` retains the separate required build/test command. Node was 22.23.4. Local production routing returned private/no-store 401 for an anonymous library request and no-store 503 for an unconfigured public detail request. Populated responses were tested with isolated native-service fixtures, not a live Odoo connection.

The local preview's first launch failed because its default Wrangler configuration directory did not exist. It was started successfully using a dedicated writable `/tmp` configuration directory; no credential or permission workaround was used. No new Odoo host request, module installation, Figma call, workflow dispatch, merge or deployment was performed.

## Blocked

Native App/auth/device acceptance, provider execution and Figma visual acceptance remain separate holds. Integration remains held for safe test workflow approval. These adapter checks do not certify the complete Academy experience or approve release.

Existing receipts identify Online 20.0+e on the separate live tenant, not the Academy test copy. The named test copy's actual version and custom-addon capability remain unverified. Authoritative test-host capability confirmation and an owner-approved supported native assessment transaction implementation are required before native acceptance, with test credentials and a fresh test copy after 28 October expiry. No inference that the proposed Odoo 19 Python addon can be installed on Online was made. Offline entitlement policy remains undefined.
