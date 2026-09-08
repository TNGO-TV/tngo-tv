import { AsyncLocalStorage } from "node:async_hooks";
import type { CustomerUser } from "../auth/customer";

export type CustomerContext = {
  user: CustomerUser | null;
  /** Never silently switch to a legacy account after a failed Clerk session. */
  clerkSessionPresent: boolean;
};

const customerContext = new AsyncLocalStorage<CustomerContext>();
export function withCustomerContext<T>(context: CustomerContext, callback: () => T): T {
  return customerContext.run(context, callback);
}
export function getCustomerContext(): CustomerContext | undefined {
  return customerContext.getStore();
}
