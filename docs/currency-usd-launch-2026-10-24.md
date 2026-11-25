# Currency: USD launch + Stripe Adaptive Pricing (site-wide)

**Date:** 2026-10-24 (America/Los_Angeles)  
**Owner override / AMMOSYNC final steer:** site-wide USD launch base + Adaptive Pricing / local presentment everywhere (Academy, Watch/creator). Open PR only — no merge/deploy.  
**Branch:** `grok/commerce-usd-launch` → `claude/integrate-lanes-20261009`  
**Repo:** `zenascapetown-code/tngo-tv`

## Decision

- **Launch:** charge and display **USD** for visitor commerce.
- **Later:** geo-local presentment via Stripe **Adaptive Pricing** on Checkout Sessions (not Payment Intents). Flags default **off**.
- Academy buy path uses Checkout Sessions `ui_mode=elements` so Adaptive Pricing can attach when enabled.

## Code map

| Area | Files |
| --- | --- |
| Domain + flags | `lib/domain/commerce-currency.ts`, `lib/server/commerce-currency.ts` |
| Stripe Sessions | `stripe-academy.ts`, `stripe-creator-subscription.ts` — all call `applyStripeAdaptivePricing` |
| UI | Academy purchase Payment Element; Course Studio “Pricing (USD)”; media/components ZAR→USD display guard |
| Env types | `cloudflare-env.d.ts`: `TNGO_GEO_CURRENCY_ENABLED`, `TNGO_STRIPE_ADAPTIVE_PRICING_ENABLED` |
| Specs | `docs/specs/commerce-currency.md` |
| Tests | `tests/commerce-currency.test.mjs` + stubs in version-49 / creator fixtures for `load()` / data-URL transpile |

## Env (launch)

| Env | Default | Notes |
| --- | --- | --- |
| `TNGO_GEO_CURRENCY_ENABLED` | unset/false | Geo visitor currency + adaptive when true |
| `TNGO_STRIPE_ADAPTIVE_PRICING_ENABLED` | follows geo | Explicit Checkout Sessions `adaptive_pricing[enabled]` |

## Owner-only (not in this PR)

1. Stripe Dashboard → Adaptive Pricing enable (TEST, then live when ready).
2. Optional: set `TNGO_STRIPE_ADAPTIVE_PRICING_ENABLED=true` / `TNGO_GEO_CURRENCY_ENABLED=true` on Worker after Dashboard is on.

## Memory note (for PR / future agents)

Site-wide commerce settlement is USD at launch. Adaptive Pricing is Checkout Sessions only — never Payment Intents. Academy Element path must stay on Sessions `ui_mode=elements`. Flags default off; Dashboard Adaptive Pricing is owner-only.

## Verification run (box, pre-PR)

- `commerce-currency.test.mjs` — pass
- `version-49-academy-stripe.test.mjs` — pass (import stub)
- `academy-code-phase.test.mjs`, `academy-paywall.integration.test.mjs`, `account-site-origin.test.mjs` — pass
