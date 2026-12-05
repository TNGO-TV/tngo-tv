import { redirect } from "next/navigation";
import { getCustomerContext } from "../lib/server/customer-context";
import { customerSignInPath } from "../lib/auth/customer";

export async function getCustomerUser() {
  return getCustomerContext()?.user ?? null;
}

export async function requireCustomerUser(returnTo: string) {
  const user = await getCustomerUser();
  if (user) return user;
  redirect(
    customerSignInPath(
      returnTo === "/studio" ? (getCustomerContext()?.studioReturnTo ?? returnTo) : returnTo,
    ),
  );
}
