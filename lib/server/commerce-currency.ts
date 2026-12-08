import { env } from "cloudflare:workers";
import { LAUNCH_CURRENCY_FLAGS, type CommerceCurrencyFlags, applyStripeAdaptivePricing as applyAdaptive, formatMoneyMinor, normalizeCurrency } from "../domain/commerce-currency";

function truthy(value: string | undefined): boolean | null {
  const raw = value?.trim().toLowerCase() ?? "";
  if (!raw) return null;
  if (raw === "true" || raw === "1" || raw === "yes") return true;
  if (raw === "false" || raw === "0" || raw === "no") return false;
  return null;
}

/** Read site-wide currency flags from Worker env. Launch defaults: geo OFF, adaptive OFF. */
export function commerceCurrencyFlags(): CommerceCurrencyFlags {
  const geo = truthy(env.TNGO_GEO_CURRENCY_ENABLED);
  const adaptive = truthy(env.TNGO_STRIPE_ADAPTIVE_PRICING_ENABLED);
  return {
    geoEnabled: geo === true,
    adaptivePricing: adaptive,
  };
}

export function applyStripeAdaptivePricing(body: URLSearchParams): URLSearchParams {
  return applyAdaptive(body, commerceCurrencyFlags());
}

export { formatMoneyMinor, normalizeCurrency, LAUNCH_CURRENCY_FLAGS };
