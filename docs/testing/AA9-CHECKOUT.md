# AA9 — Checkout return UI acceptance

Clean baseline `20b080c`. Existing Site metadata checked active/latest version **78** before work. Academy & Accounts scope; no deployment or integration of that external release. The only application change is `app/academy/checkout/[orderId]/status.tsx`.

## Reproduced defects and fixes

**AA9-F01 / P2 — stale checkout responses overwrite the current view.** The initial request was held while a manual retry returned verified access; releasing the old pending response removed the course link. Changing the order while an earlier request was outstanding also allowed the previous order's successful response to display access for the new view. Both failed at 390 and 1440 pixels. This is incorrect presentation, not a bypass of backend course authorization.

The component now keys its state by order ID and tracks request sequence numbers. Only the latest request may update payload/error; cleanup invalidates outstanding requests. A late response cannot restore the previous order's view. Terminal manual refreshes clear the scheduled polling timer. Requests already in flight are not aborted; their stale results are ignored. Automatic polling retains its 20-attempt bound and manual retry remains available.

**AA9-F02 / P2 — malformed successful responses crash or misstate access.** `{order:{},course:{}}` caused an uncaught `replaceAll` error; a string `hasAccess` value displayed a course access link. Responses now require matching order ID, nonempty string order status/course ID, string title/slug and a boolean access flag. Invalid data shows the existing retryable alert. No API contract or backend entitlement authority changes.

`evidence/AA9/components-before.json` records the original 30-observation run: 22 passed, eight failed (four checks at each width). The final harness adds further denial, order-change and cleanup checks; its count is therefore larger than the before run.

## Browser evidence

`scripts/acceptance/academy-aa9.mjs` bundles the current component and owned Academy CSS with esbuild. Framework links are rendered as anchors, all API responses are intercepted and external traffic aborted. Only the component's 2,000 ms poll timers are replaced with manually advanced callbacks; no real provider polling or elapsed-time performance measurement is claimed.

`evidence/AA9/components.json` records **44 passing observations**, 22 each at 390 × 900 and 1440 × 900 CSS pixels:

- Pending, paid with access, paid without access, expired, failed, refunded and disputed states; correct course/library navigation and test-only wording.
- Initial loading without access, 503 recovery using keyboard focus/Enter, 401/403 denial, invalid JSON, malformed payloads and wrong-order response rejection.
- Automatic polling stops after 20 requests; a manual retry still executes. Terminal states do not schedule another poll; a terminal manual refresh clears an existing timer.
- Unmount clears scheduled timers and ignores outstanding responses. Order changes immediately remove previously rendered entitlement while loading, and ignore the old order's delayed response.
- A delayed earlier pending response cannot overwrite the newer paid response or restart polling.

All final scenarios check for uncaught page errors and horizontal page overflow; none was observed. Paid-with/without-access screenshots are saved at both widths. The mobile paid-without-access screenshot was visually inspected. These are component/viewport checks, not physical devices, full accessibility, signed-in route authorization, Stripe webhooks or database/provider acceptance. Existing checkout/paywall handler and static Stripe tests remain separate evidence.

Run `node scripts/acceptance/academy-aa9.mjs` with Playwright/Chromium available, or set `TNGO_PLAYWRIGHT_MODULE` to its module path. Optional `TNGO_EVIDENCE_DIR` overrides `/tmp/tngo-academy-aa9`. Chromium needed process-sandbox escalation in this environment. No dependency or lockfile change.

## Validation and handover boundary

`node scripts/cloud-verify.mjs` passed Site identity, typecheck, lint, production build and all 48 test files, with 68 existing lint warnings and zero errors. Full verifier outcome and source hashes are recorded in `evidence/AA9/validation.json`. No shared helper, migration, schema, hosting setting, provider activation, production write or other-owner checkout change. Central Command owns integration/publication and must validate the integrated release. AA-N09's bounded component gap is closed; AA-N02 hosted Stripe test checkout and AA-N01 normal account acceptance remain open.

Next independent checkpoint: **AA10 learner library UI**. Inspect existing `app/academy/library/page.tsx` and `LearnerCourseGrid` evidence, then check populated, empty and service-error states with isolated account/library fixtures, account-specific presentation, course/progress links, desktop/mobile and bounded keyboard/reflow. Keep server identity enforcement and real persistence separate. Do not repeat AA9 fixtures or expand into provider activation. Save one bounded handoff and stop.
