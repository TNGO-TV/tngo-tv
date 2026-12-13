/**
 * Dedicated TNGO Group 2A payment gateway adapter and Loyalty Points engine for shop.tngo.tv.
 * Strictly isolated from Stripe (which is reserved exclusively for digital media & Academy on tngo.tv).
 */

export const SHOP_MEMBER_DISCOUNT_PERCENT = 10;
export const SHOP_LOYALTY_POINTS_PER_DOLLAR = 10;

export type TwoAPaymentProviderName =
  "tngo_pay" | "tngo_pay_sandbox" | "authorize_net" | "nmi" | "fortis" | "2a_pending";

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
  status: "ready_for_gateway" | "sandbox_ready" | "pending_provider_config";
  reference: string;
};

/**
 * Resolves the active 2A-friendly merchant gateway from Worker environment variables.
 * Defaults to TNGO Group Pay Sandbox when no live gateway credentials are set yet.
 * Never routes firearms/store transactions through Stripe.
 */
export function resolveTwoAPaymentProvider(env?: Record<string, unknown>): TwoAPaymentProviderName {
  const configured =
    typeof env?.SHOP_2A_PAYMENT_PROVIDER === "string"
      ? env.SHOP_2A_PAYMENT_PROVIDER.trim().toLowerCase()
      : "";
  if (
    configured === "tngo_pay" ||
    configured === "tngo_pay_sandbox" ||
    configured === "authorize_net" ||
    configured === "nmi" ||
    configured === "fortis"
  ) {
    return configured;
  }
  return "tngo_pay_sandbox";
}

export function createTwoACheckoutIntent(
  input: TwoACheckoutIntentInput,
  env?: Record<string, unknown>,
): TwoACheckoutIntentResult {
  const provider = resolveTwoAPaymentProvider(env);
  const hasKey = typeof env?.SHOP_2A_API_KEY === "string" && env.SHOP_2A_API_KEY.trim().length > 0;
  const reference = `TNGO-2A-${input.checkoutId.slice(0, 8).toUpperCase()}`;
  if (provider === "tngo_pay_sandbox") {
    return { provider, status: "sandbox_ready", reference };
  }
  return {
    provider,
    status: provider !== "2a_pending" && hasKey ? "ready_for_gateway" : "pending_provider_config",
    reference,
  };
}

export type SandboxChargeOutcome =
  | {
      approved: true;
      provider: "tngo_pay_sandbox";
      reference: string;
      authorizedAt: string;
    }
  | {
      approved: false;
      provider: "tngo_pay_sandbox";
      code: "PAYMENT_DECLINED";
      message: string;
    };

/**
 * Simulates a PCI-safe tokenized charge for the TNGO Group Pay Sandbox.
 * No real card PAN is ever accepted, stored, or logged.
 */
export function authorizeTngoSandboxCharge(options: {
  orderId: string;
  amountMinor: number;
  scenario: "approve" | "decline";
}): SandboxChargeOutcome {
  if (options.scenario === "decline") {
    return {
      approved: false,
      provider: "tngo_pay_sandbox",
      code: "PAYMENT_DECLINED",
      message: "Sandbox test card declined. Switch to Approved Test Payment to complete the order.",
    };
  }
  return {
    approved: true,
    provider: "tngo_pay_sandbox",
    reference: `TNGO-SBX-${options.orderId.slice(0, 8).toUpperCase()}`,
    authorizedAt: new Date().toISOString(),
  };
}
