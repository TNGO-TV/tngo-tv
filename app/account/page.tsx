import { requireCustomerUser } from "../customer-auth";
import { AccountScreen } from "./account-screen";
export const dynamic = "force-dynamic";
export const metadata = { title: "Your account | TNGO TV" };
/** Your account is a signed-in page: a visitor is sent to sign in and comes back to /account. */
export default async function AccountPage() {
  const user = await requireCustomerUser("/account");
  return <AccountScreen mode="account" member={{ name: user.displayName, email: user.email }} />;
}
