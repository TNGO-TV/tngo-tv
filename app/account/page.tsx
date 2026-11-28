import { AccountScreen } from "./account-screen";
export const dynamic = "force-dynamic";
export const metadata = { title: "Your account | TNGO TV" };
export default function AccountPage() {
  return <AccountScreen mode="account" />;
}
