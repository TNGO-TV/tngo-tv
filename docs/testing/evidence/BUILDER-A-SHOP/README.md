# Builder A — Shop

Branch: `claude/build-shop`. Integration base: `e4f053e87c9b8247113ef4eb7894e3d13a25d6f0`.
Builders do not merge or deploy. No pull request or Actions run was created.

## Catalogue review

`/shop`: Phone `229:2901`, Desktop `229:2902`, TV `229:2903`.
Every new frame is linked in [frames.json](frames.json). The frames are additive sections
named **FOR OWNER APPROVAL** on Shop & Account and Studios. Existing frames were preserved.
All 21 new frames use TNGO text styles, Plus Jakarta Sans and unscaled foundation instances.

`node scripts/cloud-verify.mjs`: **1,755 passed; zero failed, skipped, cancelled or todo**.
The final visual changes also passed the complete type/lint/production-build checks.
The full verification output is retained in [catalogue-cloud-verify.log.gz](catalogue-cloud-verify.log.gz).
The command uses `TNGO_TEST_CONCURRENCY=4`, `TNGO_TEST_TIMEOUT_MS=2400000` and a workspace-local
FFmpeg/FFprobe directory on PATH. No system packages or services were changed.

Native Wrangler **local** D1 applied all 107 real migrations, including additive `0144_shop_d1.sql`.
[d1-runtime.json](d1-runtime.json) confirms the tables/triggers and zero seeded products.
No remote database or live provider data was written.

Browser screenshots run the actual application against its migrated local D1, without catalogue interception.
At 390/1440/1920: no overflow, page errors or account-only requests while signed out.
The original local fallback said “My account”. The review correction now renders “Sign in”
when Clerk is disabled; actual hosted Clerk states remain unverified.
The actual public API returns 200 with an empty catalogue; see [public-api-runtime.json](public-api-runtime.json).
These captures do not claim authenticated or live Stripe acceptance.

The new D1/HTTP tests cover server-price snapshots, account isolation, stock reservations,
owner-only products/refunds, image shape refusal, idempotency and lifecycle reversals.
The actual shared signed-webhook handler is bundled and exercised with isolated provider objects:
invalid signatures/live events/under-received funds fail closed, replay is safe, and a disputed
order cannot return to paid through a delayed completion event.

The existing strict sign-in return policy stays intact. Shop resumes a selected product through
`/account/orders`; raw Shop return destinations continue to fall back to Account.
Checkout totals are USD from D1. No separate delivery tariff is invented; Stripe collects
delivery addresses for US, ZA, GB, CA, AU, NZ, DE and FR. These are implementation defaults
for owner review, not a claim that a live payment or delivery was performed.

## Reproduce browser evidence

Install Playwright 1.56.1 under `.sites-runtime/browser` and its Chromium binary under
`.sites-runtime/browser-binaries`. On this host the portable browser uses
`PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=ubuntu24.04-x64`.
Run `tests/browser/shop-pages.mjs` against the local Vite origin through
`TNGO_BROWSER_ORIGIN`; `TNGO_SHOP_ROUTES` selects the page routes.

The portable FFmpeg build is linked from the official FFmpeg download page:
`BtbN/FFmpeg-Builds`, `ffmpeg-master-latest-linux64-gpl.tar.xz`.
The downloaded artifact was verified against SHA-256
`233a9102d82f554230949521332d02aafd048aa0976ec01c4f6e049a9604346d`.

All seven routes are implemented. Final verification and the Review handoff are recorded below.

## Product review

`/shop/[product]`: Phone `229:2904`, Desktop `229:2905`, TV `229:2906`.
The product view retains a clean placeholder for missing/unpublished records; it never invents
a product. Real catalogue data enables Add to cart. Native Link navigation resets state per
route/product/account. Failed API response bodies are consumed before errors are handled.

The full suite again passes **1,755/1,755, zero skips**. Final frontend checks pass after the
response-body fix. The same browser assertions pass at all three sizes against the compiled
Worker and migrated local D1, with no overflow, page errors or account-only requests.
Receipts: [product-validation.json](product-validation.json),
[product-cloud-verify.log.gz](product-cloud-verify.log.gz), and the three `shop-product-*.png` captures.

## Cart review

`/shop/cart`: Phone `229:2907`, Desktop `229:2908`, TV `229:2909`.
The three frames and page include the always-visible Total/Price row. Cart totals come from
D1 lines; unavailable stock prevents checkout. Writes carry the existing account-switch
scope, so an in-flight request cannot mutate a newly signed-in account. Shop operations
read through a primary D1 session. The shared signed webhook retains compatibility with
existing Academy adapters while using primary sessions when supported.

The unchanged browser assertions pass against the compiled Worker and migrated local D1
at all three widths. See `cart-validation.json`, `cart-cloud-verify.log.gz`,
`cart-browser-results.json`, and `shop-cart-*.png`. No hosted payment or deployment is claimed.

## Order history review

`/shop/orders`: Phone `229:2910`, Desktop `229:2911`, TV `229:2912`.
History reads only the signed-in account's orders and paginates newest first using
`created_at` plus ID as a stable tie-breaker. Real migrated-D1 tests cover 55 orders,
equal timestamps, page continuity and another account's exclusion.

The full repository check passes 1,757 tests with zero failed, skipped, cancelled or todo.
Compiled-Worker browser checks pass at 390/1440/1920, including empty rows, focus,
no overflow and no signed-out account requests. Receipts are `orders-validation.json`,
`orders-cloud-verify.log.gz`, `orders-browser-results.json`, and `shop-orders-*.png`.
The updated structural audit covers all 21 new Figma frames.

## Order detail review

`/shop/orders/[orderId]`: Phone `229:2913`, Desktop `229:2914`, TV `229:2915`.
The empty layout retains Status/Label, Total/Price and Refunded/Price exactly as the updated
frames. Pending payments refresh by reading D1; the return page never changes payment state.
Order lines are immutable D1 snapshots and account isolation is enforced by the server.

The complete check passes 1,757 tests, zero failed/skipped/cancelled/todo. The compiled
Worker passes browser checks at all three sizes, including the full summary and no
signed-out account requests. See `order-detail-validation.json`,
`order-detail-cloud-verify.log.gz` and `shop-orders-order-*.png`.
Cart and later full checks use the supported `TNGO_TEST_CONCURRENCY=8`; all test files run.

## Merchandise review

`/studio/merchandise`: Phone `230:1502`, Desktop `230:1596`, TV `230:1675`.
Owner-only Products, Orders, Refunds and Credits read/write D1. Product changes use versions;
images normalise orientation without cropping and become still WebP with metadata removed.
Image writes require the saved product version. Product publication controls public image access.
Orders expose signed-Checkout delivery details and snapshot lines only in the owner dashboard.
All four lists have stable pagination; additive `0145_shop_history_indexes.sql` supports it.

Refund initiation records a request and uses provider idempotency. Signed webhooks alone
change payment/refund state and credits. Pending/failed refunds update their request state;
completion reconciles earlier successful refunds so delivery order cannot omit credit rows.
Provider contracts: [Stripe refunds](https://github.com/stripe/stripe-go/blob/master/refund.go)
and [Checkout delivery fields](https://github.com/stripe/stripe-php/blob/master/lib/Checkout/Session.php).

Full verification: **1,762 passed, zero failed/skipped/cancelled/todo**.
`studio-browser-results.json` measures the actual client with its parent styles in an isolated
unauthorized/empty harness: 390/1440/1920, native 350×48 controls, frame heights and form/row
positions within one pixel, all four tabs retain three empty rows, arrow-key focus works,
no page errors or account-only requests. Screenshots are `studio-merchandise-*.png`.
`studio-client-results.json` separately exercises real client controls against intercepted
HTTP with private fixtures; no deployed records or Stripe/R2 writes were made by that check.
The compiled Worker returns a sign-in redirect for the protected page and 401 for a direct
unauthenticated API probe (`studio-guard-results.json`). Real migrated-D1 tests enforce owner
membership, scope/version checks, stock, refund bounds, private delivery and webhook authority.

Native local D1 has all 108 migrations and **zero products** (`studio-d1-runtime.json`).
Review must apply `0144_shop_d1.sql` and `0145_shop_history_indexes.sql` before publishing
this Worker code. These migrations contain no product or price seeds. Builder A has applied
only local migrations and has neither merged integration nor deployed.


## Final source and Account orders

`/account/orders`: Phone `229:2916`, Desktop `229:2917`, TV `229:2918`.
Account now includes its own Orders entry. History reads the same trusted account-scoped
D1 orders. Sign-in product selection resumes through Account orders, preserving the
existing strict return-path policy and account-switch protection.

Final source verification passes **1,763 tests, zero failed/skipped/cancelled/todo**,
plus type-check, lint and production build. All six public page routes pass against the
compiled Worker and native migrated D1 at 390/1440/1920 (18 cases): no overflow,
page errors or signed-out account requests. Studio retains its separate geometry,
client-control and compiled owner-guard evidence. See `final-validation.json`,
`final-cloud-verify.log.gz`, `final-browser-results.json` and the Account captures.

Checkout recovery now comes from the account's D1 reserved order, including in a fresh
browser with no stored checkout key. Empty Cart's Checkout opens that order's real lines
and total for review; its Checkout action reuses the existing order key. Only pending
orders expose their own non-authority idempotency key; another account cannot read them.
Signed payment closes the pending recovery entry without reserving stock again.
`checkout-recovery-browser-results.json` exercises the real client with substituted
session/intercepted HTTP; provider navigation was aborted before transport. The matching
real-migration test covers durability, account isolation and signed-payment closure.

The read-only live probes in `live-review-pending.json` return 404 for all seven page
paths. Integration remains at the recorded base. **No live release or real Stripe
payment acceptance is claimed.** Review alone owns integration merges and deployment.
No authentic product, price, customer or media was fabricated to perform a hosted payment.

Implementation defaults: USD totals; up to 20 cart SKUs and 20 units per SKU; no invented
shipping charge; Checkout collects delivery for US, ZA, GB, CA, AU, NZ, DE and FR.
All source changes are confined to Shop, merchandise, account Orders and their own shared
file additions. No workflows, secrets, live Stripe configuration or Cloudflare settings changed.

## Failed-review corrections — 28 October

The latest [review response](../../../handoff/REVIEW-RESPONSE-SHOP.md) and
[verification receipt](review-corrections/verification.json) supersede the earlier acceptance
claims where noted. Source `1c066849` passes the complete 1,764-test verification and 18
compiled-Worker public browser cases. Product placeholders now use plain #E2E5DD without
border/shadow; missing or unpublished product HTTP reads return 200/null; the disabled-Clerk
guest header says Sign in. Earlier per-page logs remain historical records.

All 18 strict image comparisons **still fail** at threshold 0 with antialias differences
included: 213,983 differing pixels total. All image dimensions match. Diff PNGs and exact
counts are in `review-corrections/`. No threshold or assertion was relaxed. Studio harness
and signed-out guard evidence do not establish authenticated production-route rendering.
Hosted Stripe lifecycle and live acceptance remain unverified; no sessions or real records
were manufactured. No integration merge or deployment was performed.

To reproduce strict comparisons, install pixelmatch 7.1.0 under `.sites-runtime/pixel-tools`
(root dependencies stay unchanged), provide the approved Figma PNG export directory in
`TNGO_SHOP_FIGMA_DIR`, and run `node tests/browser/shop-review-pixels.mjs`. The script records
failures; a successful script exit is not a successful pixel acceptance decision.
