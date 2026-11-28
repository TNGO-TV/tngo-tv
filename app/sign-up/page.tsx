import { AccountScreen } from "../account/account-screen";
export const dynamic = "force-dynamic";
export const metadata = { title: "Create an account | TNGO TV" };
export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ return_to?: string }>;
}) {
  return <AccountScreen mode="sign-up" returnTo={(await searchParams).return_to} />;
}
