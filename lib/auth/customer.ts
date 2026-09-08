/** Customer identity is deliberately separate from Studio's hosted identity. */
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
    const url = new URL(value, "https://tngotv.com");
    if (url.origin !== "https://tngotv.com") return "/account";
    // Return only to customer pages, never a mutation, external redirect or Studio.
    if (url.pathname !== "/account" && url.pathname !== "/" && !/^\/academy(?:\/|$)/.test(url.pathname)) return "/account";
    return url.pathname + url.search + url.hash;
  } catch { return "/account"; }
}

export function customerSignInPath(returnTo: string) {
  return `/sign-in?return_to=${encodeURIComponent(safeAccountReturnTo(returnTo))}`;
}
