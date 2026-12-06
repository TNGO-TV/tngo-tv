# Builder B billing candidate — 27 October 2026

> Historical record. Figma was retired on 6 Dec 2026 (see docs/handoff/decisions.md). Every Figma instruction, frame reference or Figma check in this file is void.

Status: pushed candidate; not merged or released. Strict raster equality remains open.

See [28 October review corrections and current checks](builder-b-review-corrections-2026-10-28.md). That report supersedes the historical auth, Connect and TV-focus findings below.

## Pages and approved additive frames

| Route | Phone 390 | Desktop 1440 | TV 1920 |
|---|---|---|---|
| /instructors/book | [229:1397](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-1397) | [229:1467](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-1467) | [229:1521](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-1521) |
| /account/bookings | [229:1575](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-1575) | [229:1645](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-1645) | [229:1699](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-1699) |
| /account/advertising | [229:1753](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-1753) | [229:1823](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-1823) | [229:1877](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-1877) |
| /account/invoices | [229:1931](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-1931) | [229:2001](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2001) | [229:2055](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2055) |
| /course-studio/bookings | [229:2110](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2110) | [229:2195](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2195) | [229:2264](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2264) |
| /studio/advertising | [229:2333](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2333) | [229:2418](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2418) | [229:2487](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2487) |
| /studio/settlements | [229:2556](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2556) | [229:2626](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2626) | [229:2680](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2680) |
| /studio/enquiries | [229:2734](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2734) | [229:2800](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2800) | [229:2850](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2850) |
| /channel-studio/settlements | [242:1629](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=242-1629) | [242:1701](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=242-1701) | [242:1757](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=242-1757) |

## Implementation

- Migration 0150 adds native availability, orders, verified payment events, Connect recipient mappings and settlement records. It seeds no prices or people. Applied historical migrations are unchanged.
- The existing signed Stripe webhook handles native bookings, advertising invoices, refunds, disputes and Connect transfer reconciliation. Only verified payment evidence marks records paid.
- Checkout prices, currency and return URLs come from the server. Booking reservations are exclusive; immutable terms and idempotent Stripe operations protect retries. Refunds and disputes hold settlements; a refund racing a successful transfer triggers reversal. Booking cancellation cannot refund an advertising invoice; sponsor refunds require owner authority. An in-flight creation is expired or voided instead of returning a checkout URL after cancellation.
- Creator Studio supplies recipient onboarding and private invoice records. Operations Studio releases payouts. This separate recipient route is necessary because the existing Operations Studio layout permits owners only.
- Sign-in and sign-up preserve the new booking and account return routes, while retaining same-origin redirect validation.
- Enquiries remain in the existing D1 table with an owner-only CSV export, formula escaping and an explicit export bound. Account invoices read the native records plus D1 Academy orders.

## Defaults applied

- Booking checkout uses cards and a one-hour expiry, retaining Stripe’s minimum expiry headroom after reservation latency.
- USD follows the existing commercial policy. Sponsor invoices use a 30-day payment term; no price or recipient is seeded.
- Creator and instructor settlement shares use the existing 18% platform policy. The recipient view lives at /channel-studio/settlements because /studio is owner-only.

## Evidence and remaining gates

- Targeted billing tests: 22 passed, zero skipped. Tests apply every actual D1 migration.
- Browser renders: 27, with no horizontal overflow, page errors or signed-out account API calls. Public/account routes were rendered through the application. Authenticated Studio visuals were rendered in an isolated component harness with the actual parent styles, Studio navigation and global footer/help components; existing route authentication remains intact.
- Earlier TV checks passed nine views. The final rerun found a Course Studio focus regression: Watch receives arrow focus but renders a 2px outline, below the 3px check. This gate remains open.
- Full document height matches each frame; duplicate global navigation/footer/help chrome is hidden only on these billing views.
- Mapped Figma geometry: zero differences across all 27 views. Every exported mapped rectangle uses the exact Figma bounds.
- Strict full-image pixel equality is not achieved. See pixel-results.json; text/icon edge raster differences remain despite matching geometry, fonts, colours and original assets. Alternate bundled font formats and Chromium rendering settings did not produce equality. This is not a passed raster gate.
- Final cloud verification passed type-check, lint, production build and all 1,760 tests, zero failures/skips/todo, on source commit f18ad4c4. The existing auth return policy is preserved; new billing returns resume through a validated Account query bridge.
- Real authenticated Stripe/Connect acceptance and live deployment verification have not been performed. They require Review to merge the candidate and use authenticated customer/recipient sessions. No secrets or fabricated people were used to manufacture acceptance.

[Evidence](../testing/evidence/BUILDER-B-20261027/)

No GitHub Actions, pull requests, Cloudflare settings, secrets or live Stripe operations were changed.
