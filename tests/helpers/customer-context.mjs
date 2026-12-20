import { withCustomerContext } from "../../lib/server/customer-context.ts";

export { getCustomerContext } from "../../lib/server/customer-context.ts";

export function asCustomer(email, accountUserId, callback, canUseOwnerMembership = false) {
  const user =
    email || accountUserId?.startsWith("trigger:")
      ? {
          email,
          accountUserId,
          displayName: email,
          fullName: null,
          provider: accountUserId?.startsWith("trigger:") ? "trigger" : "clerk",
        }
      : null;
  return withCustomerContext(
    { user, canUseOwnerMembership, clerkSessionPresent: Boolean(user) },
    callback,
  );
}
