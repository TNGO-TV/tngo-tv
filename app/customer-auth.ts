import { redirect } from "next/navigation";
import { getCustomerContext } from "../lib/server/customer-context";
import { getChatGPTUser } from "./chatgpt-auth";
import { customerSignInPath } from "../lib/auth/customer";

export async function getCustomerUser() {
  const context = getCustomerContext();
  if (context?.user) return context.user;
  if (context?.clerkSessionPresent) return null;
  return getChatGPTUser();
}

export async function requireCustomerUser(returnTo: string) {
  const user = await getCustomerUser();
  if (user) return user;
  redirect(customerSignInPath(returnTo));
}
