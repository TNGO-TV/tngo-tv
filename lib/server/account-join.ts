import { joinDestination, joinPath } from "../auth/join";
import { sha256Hex } from "./crypto";

export const JOIN_COOKIE = "__Secure-tngo_join_return";
const attributes = "; Path=/account/billing; Secure; HttpOnly; SameSite=Lax";

// Checkout returns to Billing for both success and cancellation. This short-lived,
// account-bound hint restores navigation only. getAccess reads the actual payment state.
export async function checkoutReturnCookie(account: string, destination: string) {
  return (
    JOIN_COOKIE +
    "=" +
    (await sha256Hex(account)) +
    "." +
    btoa(joinDestination(destination)) +
    attributes +
    "; Max-Age=7200"
  );
}

export async function resumeCheckout(value: string, account: string) {
  const split = value.indexOf(".");
  if (split !== 64 || value.slice(0, split) !== (await sha256Hex(account))) return null;
  try {
    return joinPath(atob(value.slice(split + 1))) + "&checkout_return=1";
  } catch (error) {
    if (error instanceof DOMException && error.name === "InvalidCharacterError") return null;
    throw error;
  }
}
export const clearCheckoutCookie = JOIN_COOKIE + "=" + attributes + "; Max-Age=0";
