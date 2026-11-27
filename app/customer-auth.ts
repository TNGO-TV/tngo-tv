import { redirect } from "next/navigation";
import { getCustomerContext } from "../lib/server/customer-context";
import { actorEmail, actorUserId } from "../lib/server/request";
import { customerSignInPath } from "../lib/auth/customer";

export async function getCustomerUser(request?: Request) {
  const context = getCustomerContext();
  if (context) return context.user;
  if (!request) return null;
  const email = actorEmail(request);
  return email ? { email, accountUserId: actorUserId(request), displayName: email, fullName: null } : null;
}

export async function requireCustomerUser(returnTo: string) {
  const user = await getCustomerUser();
  if (user) return user;
  redirect(customerSignInPath(returnTo));
}
