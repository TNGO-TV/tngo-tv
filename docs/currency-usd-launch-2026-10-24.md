# Currency: USD launch + Stripe Adaptive Pricing (site-wide)

**Date:** 2026-10-24 (America/Los_Angeles)  
**Owner override / AMMOSYNC final steer:** site-wide USD launch base + Adaptive Pricing / local presentment everywhere (Academy, Shop, Watch/creator, sponsor). Open PR only — no merge/deploy.  
**Branch:** `grok/commerce-usd-launch` → `claude/integrate-lanes-20261009`  
**Repo:** `zenascapetown-code/tngo-tv`

## Decision

- **Launch:** charge and display **USD** for visitor commerce. Do **not** change TNGo Media company fiscal country / books in Odoo (ZA/ZAR books may remain).
- **Later:** geo-local presentment via Stripe **Adaptive Pricing** on Checkout Sessions (not Payment Intents). Flags default **off**.
- Academy buy path uses Checkout Sessions `ui_mode=elements` so Adaptive Pricing can attach when enabled.

## Code map

| Area | Files |
| --- | --- |
| Domain + flags | `lib/domain/commerce-currency.ts`, `lib/server/commerce-currency.ts` |
| Odoo USD stamp | `lib/server/odoo/currency.ts`, `catalogue.ts`, `sales.ts`, `studio.ts`, `embedded-checkout.ts` |
| Stripe Sessions | `stripe-academy.ts`, `merchandise-stripe-odoo.ts`, `stripe-creator-subscription.ts`, `sponsor-billing.ts`, `odoo/sales.ts`, `odoo/embedded-checkout.ts` — all call `applyStripeAdaptivePricing` |
| UI | Academy purchase Payment Element; Course Studio “Pricing (USD)”; media/components ZAR→USD display guard |
| Env types | `cloudflare-env.d.ts`: `TNGO_GEO_CURRENCY_ENABLED`, `TNGO_STRIPE_ADAPTIVE_PRICING_ENABLED`, `ACADEMY_ODOO_USD_PRICELIST_ID` |
| Specs | `docs/specs/commerce-currency.md`, currency section in `docs/academy-odoo.md` |
| Tests | `tests/commerce-currency.test.mjs` + stubs in version-49 / merch / sponsor / creator fixtures for `load()` / data-URL transpile |

## Env (launch)

| Env | Default | Notes |
| --- | --- | --- |
| `TNGO_GEO_CURRENCY_ENABLED` | unset/false | Geo visitor currency + adaptive when true |
| `TNGO_STRIPE_ADAPTIVE_PRICING_ENABLED` | follows geo | Explicit Checkout Sessions `adaptive_pricing[enabled]` |
| `ACADEMY_ODOO_USD_PRICELIST_ID` | optional | Prefer this USD pricelist on Academy orders |

## Owner-only (not in this PR)

1. Stripe Dashboard → Adaptive Pricing enable (TEST, then live when ready).
2. Optional: set `TNGO_STRIPE_ADAPTIVE_PRICING_ENABLED=true` / `TNGO_GEO_CURRENCY_ENABLED=true` on Worker after Dashboard is on.
3. Prefer a USD pricelist on Odoo **test** for paid Academy courses so order totals match Stripe.

## Memory note (for PR / future agents)

Site-wide commerce settlement is USD at launch. Adaptive Pricing is Checkout Sessions only — never Payment Intents. Academy Element path must stay on Sessions `ui_mode=elements`. Odoo `currency_id`/pricelist stamps USD; do not change company fiscal country. Flags default off; Dashboard Adaptive Pricing is owner-only.

## Verification run (box, pre-PR)

- `commerce-currency.test.mjs` — pass
- `version-49-academy-stripe.test.mjs` — pass (import stub)
- `academy-code-phase.test.mjs`, `merchandise-stripe-odoo.test.mjs`, `sponsor-billing.integration.test.mjs`, `creator-stripe-odoo.test.mjs`, `academy-paywall.integration.test.mjs`, `account-site-origin.test.mjs` — pass
