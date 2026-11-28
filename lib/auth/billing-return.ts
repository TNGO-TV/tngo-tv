import { safeAccountReturnTo as accountReturnTo } from "./customer";

const destinations = new Set([
  "/account/bookings",
  "/account/advertising",
  "/account/invoices",
  "/instructors/book",
]);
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
    return url.origin === "https://tngo.tv" && destinations.has(url.pathname)
      ? url.pathname + url.search + url.hash
      : "/account";
  } catch {
    return "/account";
  }
}
export function billingSignInDestination(value: string): string {
  const target = safeAccountReturnTo(value);
  return target === "/account"
    ? accountReturnTo(value)
    : "/account?billing_return_to=" + encodeURIComponent(target);
}
export function billingAccountDestination(search: string): string | null {
  const target = safeAccountReturnTo(new URLSearchParams(search).get("billing_return_to"));
  return target === "/account" ? null : target;
}
