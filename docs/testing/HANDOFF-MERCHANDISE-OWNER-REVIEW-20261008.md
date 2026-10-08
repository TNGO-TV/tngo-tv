# Owner merchandise refund and credit review panel — 8 October 2026

New owner UI route: `/studio/merchandise`. Command should insert **Refunds & credits** linking to that route in the existing Studio navigation. Shared navigation, Studio page/layout, server/runtime and migrations were not edited. This increment follows Media parent `9ffe384d596a70e8a46672280165d8ea44e48c1e` and expects the already integrated canonical merchandise refund/credit APIs.

## Owner behavior

The existing `/studio` layout remains the authority for owner identity and membership; API owner/same-origin guards remain authoritative. The client follows the existing real Clerk `useAuth` pattern and remounts on user/session changes. Account, task or target changes also remount the entire review workspace, abort in-flight requests and ignore late responses. Sensitive form, preview, approval and receipt state lives only in component memory. No localStorage or automatic reads, retries, advances or approvals.

Owners select application account/order/refund/credit IDs. No native accounting or provider write selector is offered. Native references in the draft are read-only labels. Each refund action is separate: save the reviewed amount/version/reason, prepare the refund, process the test refund. A succeeded provider result makes invoice allocation available.

The invoice preview displays its human number, date, total and refund amount, plus each original quantity, unit price, discount, subtotal, tax and total. No lines, amounts or accounting date are selected automatically. Allocation edits clear the approval checkbox. The owner explicitly saves reviewed allocation, explicitly creates the credit draft, then sees the complete 15-field native snapshot as descriptive facts with all 11-field credit lines and 9-field journal entries. Debit/credit, signed balance, currency amounts and tax references are visible; raw JSON is not the review interface. The client verifies the snapshot SHA256 before enabling review.

The exact draft requires a fresh reason and confirmation. Applying the approved credit is another explicit action. The final state is **Applied — awaiting verification**. There is no accounting finalization button or order-completion claim; Command can add the finalized action after integrating this freeze.

Errors, uncertain outcomes and pending leases hold mutations. Saved-status checks are explicit `get` requests. Lost begin replies retain the request ID and deterministically derived **application** operation ID, matching the existing server journal identity, so recovery reads do not repeat a mutation. A successful read never automatically performs the next step. HTTP 503 unconfigured responses are clearly presented without pretending a result or enabling provider setup.

## Validation and boundaries

- Final whole-application TypeScript check and focused ESLint passed.
- Four focused tests cover exact cents, invalid monetary input, complete/balanced native snapshot shape, invalid draft/phase state and scoped recovery identities.
- Ten sandbox-enabled Chromium cases passed. The actual React panel calls canonical HTTP factories and real in-memory SQLite journals. Tests exercise refund and credit flows at 390px and 1440px, explicit step counts, exact snapshot approval, single application, unchanged paid order/finalization, lost native reply, pending lease hold, lost begin acknowledgement recovered through the real derived journal ID, unconfigured 503, changed snapshot hash, owner revocation and late replies after target/session changes. The transport intentionally ignores AbortSignal to prove the stale-response guards.
- Desktop draft and narrow refund screenshots visually inspected. No horizontal overflow or page errors. Browser version and exact case receipts are in the evidence folder.
- Clerk hook/request identity and native/provider boundaries are explicitly synthetic. No real Stripe refund, Odoo credit, customer mutation, hosted access change or deployment occurred. Owner-only layout remains existing application code; its hosted enforcement was not re-tested here.
- The first browser attempt timed out at the task selector while the VPS was under heavy pressure. Its failure log is preserved. The selector now has an explicit accessible name; the final focused run passed after memory recovered. Browser contexts and SQLite fixtures were closed. Only own `/var/tmp/tngo-merch-review-*` runtime/cache/temp paths were used.
- No broad/full suite or production build was repeated, per coordinated VPS resource limits. Browser bundling exercised the new component and CSS; Command owns the combined build/test run after integration.

Evidence: `docs/testing/evidence/MERCHANDISE-OWNER-REVIEW-20261008/`. Exact owned-source hashes and canonical API/native snapshot reference hashes are in `TESTED-SOURCE.json`.

Run the focused browser script with existing package/executable paths in `TNGO_PLAYWRIGHT_MODULE` and `TNGO_CHROMIUM_PATH`, own temporary/cache/runtime directories, `TNGO_MEDIA_BROWSER_SCRATCH`, and optional `TNGO_MERCHANDISE_API_SOURCE_ROOT` pointing at a checkout containing the integrated APIs. Default service source is the current checkout. The script uses fixtures only and does not alter source in the service reference checkout.

Generated tsconfig.tsbuildinfo and pre-existing Python caches remain outside the commit and are preserved in the VPS checkpoint overlay. Original Tasks 14/15 acceptance is unchanged by this separate UI assignment.
