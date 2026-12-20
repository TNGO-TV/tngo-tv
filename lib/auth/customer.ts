import { PAYWALL_ENFORCED } from "../domain/paywall";
/** Verified TNGO identity; workspace privileges are resolved separately. */
export type CustomerUser = {
  accountUserId: string;
  email: string;
  displayName: string;
  fullName: string | null;
  provider: "clerk" | "trigger";
};

export function safeAccountReturnTo(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    /[\\\u0000-\u001f]/.test(value)
  )
    return "/account";
  try {
    const url = new URL(value, "https://tngo.tv");
    if (url.origin !== "https://tngo.tv") return "/account";
    if (url.pathname === "/account/orders") return url.pathname + url.search + url.hash;
    // Return only to recognised pages; workspace routes enforce their own permissions.
    if (
      !(PAYWALL_ENFORCED && url.pathname === "/sign-up") &&
      url.pathname !== "/account" &&
      url.pathname !== "/account/settings" &&
      url.pathname !== "/invite/accept" &&
      url.pathname !== "/welcome" &&
      url.pathname !== "/account/community" &&
      url.pathname !== "/account/templates" &&
      url.pathname !== "/account/billing" &&
      url.pathname !== "/activate" &&
      url.pathname !== "/" &&
      url.pathname !== "/creators/onboarding" &&
      !/^\/(?:watch|social|brands|creators|businesses|academy|studio|channel-studio|course-studio|channel-access)(?:\/|$)/.test(
        url.pathname,
      )
    )
      return "/account";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/account";
  }
}

export function customerSignInPath(returnTo: string) {
  return `/sign-in?return_to=${encodeURIComponent(safeAccountReturnTo(returnTo))}`;
}
