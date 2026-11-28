import { AccountScreen } from "../account/account-screen";
export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in | TNGO TV" };
export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ return_to?: string }>;
}) {
  return <AccountScreen mode="sign-in" returnTo={(await searchParams).return_to} />;
}
