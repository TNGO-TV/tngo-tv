/**
 * TNGO visitor commerce currency policy (site-wide).
 *
 * Launch (owner, 24 Oct 2026): settlement and visitor display are USD only.
 * Geo → local presentment is a switchable layer (Stripe Adaptive Pricing on
 * Checkout Sessions). Flags are supplied by the server env reader — domain
 * stays free of Cloudflare imports.
 *
 * Adaptive Pricing is Checkout Sessions only (not Payment Intents). Academy
 * Element checkout uses Checkout Sessions ui_mode=elements for this reason.
 */

export const LAUNCH_CURRENCY = "USD" as const;
export type IsoCurrency = string;

/** Stub map for later geo presentment. Used only when geoCurrency is enabled. */
export const GEO_CURRENCY_BY_COUNTRY: Readonly<Record<string, IsoCurrency>> = {
  US: "USD",
  CA: "CAD",
  GB: "GBP",
  AU: "AUD",
  NZ: "NZD",
  EU: "EUR",
  DE: "EUR",
  FR: "EUR",
  NL: "EUR",
  IE: "EUR",
  ES: "EUR",
  IT: "EUR",
  PT: "EUR",
  BE: "EUR",
  AT: "EUR",
  FI: "EUR",
  SE: "SEK",
  NO: "NOK",
  DK: "DKK",
  CH: "CHF",
  JP: "JPY",
  SG: "SGD",
  HK: "HKD",
  IN: "INR",
  ZA: "ZAR",
  BR: "BRL",
  MX: "MXN",
  AE: "AED",
};

export type CommerceCurrencyFlags = {
  /** When false (launch default), visitor currency is always USD. */
  geoEnabled: boolean;
  /**
   * Stripe Adaptive Pricing on Checkout Sessions.
   * null = follow geoEnabled; true/false = explicit override.
   */
  adaptivePricing: boolean | null;
};

export const LAUNCH_CURRENCY_FLAGS: CommerceCurrencyFlags = {
  geoEnabled: false,
  adaptivePricing: false,
};

export function normalizeCurrency(value: unknown): IsoCurrency {
  return typeof value === "string" && /^[A-Za-z]{3}$/.test(value.trim())
    ? value.trim().toUpperCase()
    : "";
}

export function launchCurrency(): typeof LAUNCH_CURRENCY {
  return LAUNCH_CURRENCY;
}

/** Settlement / integration currency for Stripe prices and Odoo sale orders. */
export function settlementCurrency(): typeof LAUNCH_CURRENCY {
  return LAUNCH_CURRENCY;
}

/**
 * Visitor display currency.
 * Launch: always USD. Later: country → GEO_CURRENCY_BY_COUNTRY, else USD.
 */
export function resolveVisitorCurrency(
  input: { countryCode?: string | null; flags?: CommerceCurrencyFlags } = {},
): IsoCurrency {
  const flags = input.flags ?? LAUNCH_CURRENCY_FLAGS;
  if (!flags.geoEnabled) return LAUNCH_CURRENCY;
  const country = (input.countryCode || "").trim().toUpperCase();
  if (country && GEO_CURRENCY_BY_COUNTRY[country]) return GEO_CURRENCY_BY_COUNTRY[country];
  return LAUNCH_CURRENCY;
}

export function isAdaptivePricingEnabled(flags: CommerceCurrencyFlags = LAUNCH_CURRENCY_FLAGS): boolean {
  if (flags.adaptivePricing === true) return true;
  if (flags.adaptivePricing === false) return false;
  return flags.geoEnabled;
}

export function formatMoneyMinor(
  amountMinor: number,
  currency: string = LAUNCH_CURRENCY,
  locale = "en-US",
): string {
  const code = normalizeCurrency(currency) || LAUNCH_CURRENCY;
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency: code }).format(amountMinor / 100);
  } catch {
    return `${code} ${(amountMinor / 100).toFixed(2)}`;
  }
}

/** Apply Checkout Sessions adaptive_pricing fields. Call for every session create. */
export function applyStripeAdaptivePricing(
  body: URLSearchParams,
  flags: CommerceCurrencyFlags = LAUNCH_CURRENCY_FLAGS,
): URLSearchParams {
  body.set("adaptive_pricing[enabled]", isAdaptivePricingEnabled(flags) ? "true" : "false");
  return body;
}
