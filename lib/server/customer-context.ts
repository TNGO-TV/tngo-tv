import { AsyncLocalStorage } from "node:async_hooks";
import type { CustomerUser } from "../auth/customer";

export type CustomerContext = {
  user: CustomerUser | null;
  clerkSessionPresent: boolean;
  studioReturnTo?: string;
  studioHost?: boolean;
  db?: D1Database;
  canUseOwnerMembership?: boolean;
};

const customerContext = new AsyncLocalStorage<CustomerContext>();
export function withCustomerContext<T>(context: CustomerContext, callback: () => T): T {
  return customerContext.run(context, callback);
}
export function getCustomerContext(): CustomerContext | undefined {
  return customerContext.getStore();
}

export function isHttpLoopback(request?: Request): boolean {
  if (!request) return false;
  const url = new URL(request.url);
  return url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
}

/** Owner rights require an explicitly bound customer identity, never email alone. */
export function ownerIdentityAllowed(
  email: string,
  accountUserId = "",
  request?: Request,
): boolean {
  const context = getCustomerContext();
  if (!context) return isHttpLoopback(request) && !accountUserId.startsWith("clerk:");
  return Boolean(
    context.user &&
    context.canUseOwnerMembership &&
    context.user.email === email.trim().toLowerCase() &&
    (!accountUserId || context.user.accountUserId === accountUserId),
  );
}
