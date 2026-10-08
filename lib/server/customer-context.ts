import { AsyncLocalStorage } from "node:async_hooks";
import type { CustomerUser } from "../auth/customer";

export type CustomerContext = {
  user: CustomerUser | null;
  /** Never silently switch to a legacy account after a failed Clerk session. */
  clerkSessionPresent: boolean;
  canUseOwnerMembership?: boolean;
};

const customerContext = new AsyncLocalStorage<CustomerContext>();
export function withCustomerContext<T>(context: CustomerContext, callback: () => T): T {
  return customerContext.run(context, callback);
}
export function getCustomerContext(): CustomerContext | undefined {
  return customerContext.getStore();
}

/** Owner rights require an explicitly bound Clerk subject, never email alone. */
export function ownerIdentityAllowed(email: string, accountUserId = ""): boolean {
  const context = getCustomerContext();
  if (!context) return !accountUserId.startsWith("clerk:");
  return Boolean(context.user && context.canUseOwnerMembership
    && context.user.email === email.trim().toLowerCase()
    && (!accountUserId || context.user.accountUserId === accountUserId));
}
