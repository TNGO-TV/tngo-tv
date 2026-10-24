# Commerce currency (site-wide)

Owner (24 Oct 2026): **Everything runs in whatever currency the geo location is**; **launch is USD only for now**.

## Launch

- Settlement / integration currency: **USD**
- Visitor display (Academy, Shop, Creator, advertising Checkout): **USD**
- Stripe Checkout Sessions set `adaptive_pricing[enabled]=false` explicitly so Dashboard defaults cannot surprise launch
- Academy Element checkout uses Checkout Sessions `ui_mode=elements` (Adaptive Pricing is not available on Payment Intents)

## Later (geo presentment)

1. Set `TNGO_GEO_CURRENCY_ENABLED=true` (and/or `TNGO_STRIPE_ADAPTIVE_PRICING_ENABLED=true`)
2. Enable Adaptive Pricing in the Stripe Dashboard (Payments settings) — required for presentment to activate
3. `resolveVisitorCurrency({ countryCode })` uses `GEO_CURRENCY_BY_COUNTRY` (stub map in `lib/domain/commerce-currency.ts`)
4. Checkout Sessions receive `adaptive_pricing[enabled]=true`; Academy Elements pass `adaptivePricing.allowed` and mount Currency Selector when allowed

## Code

| File | Role |
| --- | --- |
| `lib/domain/commerce-currency.ts` | Launch currency, geo map stub, Adaptive Pricing helpers |
| `lib/server/commerce-currency.ts` | Worker env → flags |
| `lib/server/odoo/currency.ts` | Resolve USD `res.currency` / pricelist; stamp Academy orders |
| Shop / Creator / Sponsor / Academy session creators | Call `applyStripeAdaptivePricing(body)` |

## Odoo

Do **not** change TNGo Media company fiscal country to force USD. Prefer a USD pricelist / USD `currency_id` on Academy (and shop) sale orders. Company books may stay ZAR while visitors see and pay USD at launch.

## Owner / Dashboard

Adaptive Pricing must also be enabled in the Stripe Dashboard for presentment to appear. Code alone cannot flip that Dashboard switch.
