import { requireCustomerUser } from "../customer-auth";
import { AgeGateBoundary } from "../age-gate";
import { SiteHeader } from "../site-header";
import { AccountScreen } from "./account-screen";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your account | TNGO TV" };

/** Your account is a signed-in page: a visitor is sent to sign in and comes back to /account. */
export default async function AccountPage() {
  const user = await requireCustomerUser("/account");
  return (
    <div className="min-h-screen bg-[#0B0C0E] text-white">
      <AgeGateBoundary />
      <SiteHeader />
      <AccountScreen mode="account" member={{ name: user.displayName, email: user.email }} />
    </div>
  );
}
