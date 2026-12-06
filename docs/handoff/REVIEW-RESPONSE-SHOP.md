# Shop failed-review response

> Historical record. Figma was retired on 6 Dec 2026 (see docs/handoff/decisions.md). Every Figma instruction, frame reference or Figma check in this file is void.

Branch: `claude/build-shop`. Reviewed candidate: `a720aa3a651404155a80155af7c744d3ffa8b724`.
Correction source: `1c066849`; the following evidence commit contains the compiled captures and receipts.
Integration base remains `e4f053e87c9b8247113ef4eb7894e3d13a25d6f0`.
This is a correction resubmission, not a claim that Review has accepted, merged or deployed Shop.

## Required findings

| Finding | Correction / remaining acceptance |
|---|---|
| Calendar rule overrides product placeholders | Builder-owned scoped selector now wins: `#shop-root .shopTile .edMedia.edPlacecard`. All compiled public captures assert plain `rgb(226, 229, 221)`, border `0px`, shadow `none`, radius `10px` and 4:5 aspect ratio. Studio retains its dark surface. |
| Missing product request fails with 404 | Public product HTTP reads translate only `SHOP_NOT_FOUND` into `200 {product:null}`. Missing and unpublished records share that empty response; other errors retain their error handling. Actual migrated-SQLite HTTP tests cover both and exclude draft products from catalogue output. The internal product lookup retains its not-found semantics. All 18 browser cases assert no failed product requests or application console errors. |
| Guest header differs from frame | Shop uses the existing FoundationsHeader with a Sign in / Join TNGO fallback when customer sessions are disabled. When enabled, the existing AccountNavigation handles Clerk state. Desktop and TV browser checks assert Sign in. Actual hosted/authenticated Clerk behavior remains unverified. |
| Strict images differ | Placeholder paint and guest header are fixed. Desktop/TV H1 line box now matches the Foundation export's 50px height, eliminating the extra product-page pixel. An identity opacity filter makes Chromium text composite in grayscale without changing font size, colour or scale. All 18 image dimensions now match. **All 18 strict comparisons still fail**: 213,983 differing pixels at threshold 0 with antialias differences included. Remaining glyph, icon and rounded-edge raster differences are recorded, not waived. |
| Actual Studio / hosted Stripe acceptance missing | Remains **UNVERIFIED**. The actual MerchandiseView's empty unauthorized harness passes geometry, tabs and keyboard focus at 3 widths. The compiled protected page redirects signed-out users (307) and its API returns 401. Neither establishes authenticated production-route rendering or hosted payment/refund/dispute/expiry acceptance. No records, sessions or public content were manufactured to obtain them. |

The two canonical tngo.tv favicon requests still produce CSP errors at the loopback origin.
The browser receipt keeps these environment errors separate and asserts that other application
console errors are absent. No CSP, Cloudflare setting, workflow, secret or live Stripe mode changed.

## Validation

`node scripts/cloud-verify.mjs` passes type-check, lint, production build and **1,764 tests**,
with zero failures, skips, cancellations or todo. Supported concurrency 8 and timeout 2400000
were used, with the existing checksum-verified workspace-local FFmpeg on PATH. No tests were
removed, skipped or weakened. The new HTTP case adds missing/unpublished product coverage.

The compiled Worker runs against this workspace's native migrated local D1 with zero products.
All six public routes pass at 390, 1440 and 1920 (18 cases), including existing overflow,
page-error, signed-out account-request and keyboard-focus checks plus the new paint/API/header
checks. No migrations were added or modified by this correction. The 21 Figma frames are unchanged.

- [Verification receipt](../testing/evidence/BUILDER-A-SHOP/review-corrections/verification.json)
- [Full verification log](../testing/evidence/BUILDER-A-SHOP/review-corrections/cloud-verify.log.gz)
- [Compiled public browser results](../testing/evidence/BUILDER-A-SHOP/review-corrections/compiled-browser-results.json)
- [Strict pixel counts](../testing/evidence/BUILDER-A-SHOP/review-corrections/pixel-results.json) and adjacent diff PNGs
- [Studio harness](../testing/evidence/BUILDER-A-SHOP/review-corrections/studio-harness-results.json)
- [Compiled signed-out guard](../testing/evidence/BUILDER-A-SHOP/review-corrections/studio-guard-results.json)
- [All page/frame links](BUILDER-A-SHOP-READY.md)

Review alone owns integration merges and deployment. This response does not mark Builder A complete;
strict pixel acceptance, authenticated hosted acceptance and real Stripe TEST lifecycle remain open.
