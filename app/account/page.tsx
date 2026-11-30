import { requireCustomerUser } from "../customer-auth";
import { AccountScreen } from "./account-screen";
export const dynamic = "force-dynamic";
export const metadata = { title: "Your account | TNGO TV" };
/** Your account is a signed-in page: a visitor is sent to sign in and comes back here (with the
 * same query, e.g. a billing-portal return), as /account/billing does. */
export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams))
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value])
      query.append(key, item);
  const user = await requireCustomerUser(query.size ? `/account?${query}` : "/account");
  return <AccountScreen mode="account" member={{ name: user.displayName, email: user.email }} />;
}
