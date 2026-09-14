# AA17 — Account inventory UI

Clean baseline `e1e832e`; second of three checkpoints requested in this task. Task-entry Site metadata active/latest version 79. No deployment or account/provider mutation.

**AA17-F01 / P2:** malformed successful inventory responses were accepted without validation. Missing counts crashed rendering; null produced no actionable error, negative counts rendered and invalid dates showed invalid timestamps. The screen now requires a parseable timestamp and all eleven nonnegative safe-integer count values, routing failures to its existing retryable alert. Server/API/auth behavior is unchanged.

**AA17-F02 / P2:** the screen instructed the owner to complete an account reset and verify a replacement owner, despite the current mandate to preserve existing accounts. That stale guidance now describes reviewing grants and related TV/playback/history records. No reset capability, owner replacement or permission change was added or performed.

**22 final browser observations** at 390×900 and 1440×900: loading disables refresh, all eleven counts and navigation display, current operational guidance, 401/403/503 errors recover via keyboard refresh, malformed response rejection, refresh failure clears old counts, and unmount ignores a pending response. Original run: 12 passed, ten failed (five checks at each width). Final run has no observed uncaught errors or horizontal overflow. Mobile populated screenshot inspected.

The actual Accounts page and styles run with intercepted synthetic GET counts. Existing `tests/clerk-customer.integration.test.mjs` executes inventory API checks separately; browser fixtures do not establish owner authentication, real counts, Clerk records, session expiry or provider recovery. Styles are bundled directly with esbuild, not the full production app shell. Harness: `scripts/acceptance/academy-aa17.mjs`; optional `TNGO_PLAYWRIGHT_MODULE` and `TNGO_EVIDENCE_DIR`. Chromium required process-sandbox escalation.

Evidence: `evidence/AA17/`. Full verifier results/hashes recorded in `validation.json`. Only application change: `app/studio/accounts/page.tsx`. No shared helper, schema/migration, dependency, hosting/provider setting or other-owner checkout changed. Central Command integrates/validates the release. Next AA18: Marketing opportunity UI, keeping component visibility and synthetic opening separate from real handler/owner authorization and publication.

Full cloud verifier passed identity, typecheck, lint, production build and **49 test files**, with 68 existing lint warnings and zero errors.
