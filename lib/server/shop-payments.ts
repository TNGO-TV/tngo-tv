/**
 * Dedicated 2A-friendly payment provider adapter and Loyalty Points engine for shop.tngo.tv.
 * Strictly isolated from Stripe (which is reserved exclusively for digital media & Academy on tngo.tv).
 */

export const SHOP_MEMBER_DISCOUNT_PERCENT = 10;
export const SHOP_LOYALTY_POINTS_PER_DOLLAR = 10;

export type TwoAPaymentProviderName = "authorize_net" | "nmi" | "fortis" | "2a_pending";

export function calculateMemberPriceMinor(priceMinor: number): number {
  if (!Number.isFinite(priceMinor) || priceMinor <= 0) return 0;
  return Math.max(1, Math.round((priceMinor * (100 - SHOP_MEMBER_DISCOUNT_PERCENT)) / 100));
}

export function calculateLoyaltyPointsEarned(amountMinor: number): number {
  if (!Number.isFinite(amountMinor) || amountMinor <= 0) return 0;
  return Math.floor((amountMinor / 100) * SHOP_LOYALTY_POINTS_PER_DOLLAR);
}

export type TwoACheckoutIntentInput = {
  checkoutId: string;
  amountMinor: number;
  currency: string;
  customerEmail: string;
  customerPhone: string;
  fflChoice: string;
};

export type TwoACheckoutIntentResult = {
  provider: TwoAPaymentProviderName;
  status: "ready_for_gateway" | "pending_provider_config";
  reference: string;
};

/**
 * Resolves the active 2A-friendly merchant gateway from Worker environment variables.
 * Never routes firearms/store transactions through Stripe.
 */
export function resolveTwoAPaymentProvider(env?: Record<string, unknown>): TwoAPaymentProviderName {
  const configured =
    typeof env?.SHOP_2A_PAYMENT_PROVIDER === "string"
      ? env.SHOP_2A_PAYMENT_PROVIDER.trim().toLowerCase()
      : "";
  if (configured === "authorize_net" || configured === "nmi" || configured === "fortis") {
    return configured;
  }
  return "2a_pending";
}

export function createTwoACheckoutIntent(
  input: TwoACheckoutIntentInput,
  env?: Record<string, unknown>,
): TwoACheckoutIntentResult {
  const provider = resolveTwoAPaymentProvider(env);
  const hasKey = typeof env?.SHOP_2A_API_KEY === "string" && env.SHOP_2A_API_KEY.trim().length > 0;
  return {
    provider,
    status: provider !== "2a_pending" && hasKey ? "ready_for_gateway" : "pending_provider_config",
    reference: `TNGO-2A-${input.checkoutId.slice(0, 8).toUpperCase()}`,
  };
}
