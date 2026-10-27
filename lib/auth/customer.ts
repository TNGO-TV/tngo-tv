/** Verified TNGO identity; workspace privileges are resolved separately. */
export type CustomerUser = {
  accountUserId: string;
  email: string;
  displayName: string;
  fullName: string | null;
  provider: "clerk";
};

export function safeAccountReturnTo(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f]/.test(value)) return "/account";
  try {
    const url = new URL(value, "https://tngo.tv");
    if (url.origin !== "https://tngo.tv") return "/account";
    const shopReturn = /^\/shop(?:\/(?:books|cart|orders(?:\/[A-Za-z0-9_-]{1,200})?|(?:creator|instructor)\/[a-z0-9]+(?:-[a-z0-9]+)*))?$/.test(url.pathname);
    // Return only to recognised pages; workspace routes enforce their own permissions.
    if (url.pathname !== "/account" && url.pathname !== "/account/settings" && url.pathname !== "/beta/accept" && url.pathname !== "/account/community" && url.pathname !== "/account/templates" && url.pathname !== "/account/billing" && url.pathname !== "/account/bookings" && !shopReturn && url.pathname !== "/activate" && url.pathname !== "/" && url.pathname !== "/creators/onboarding" && !/^\/(?:watch|social|academy|studio|brand-studio|channel-studio|course-studio|brand-access|channel-access)(?:\/|$)/.test(url.pathname)) return "/account";
    return url.pathname + url.search + url.hash;
  } catch { return "/account"; }
}

export function customerSignInPath(returnTo: string) {
  return `/sign-in?return_to=${encodeURIComponent(safeAccountReturnTo(returnTo))}`;
}
