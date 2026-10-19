import { AccountScreen } from "../../account/account-screen";
import { CREATOR_ONBOARDING_PATH } from "../../../lib/domain/creator-signup";

export const dynamic = "force-dynamic";
export const metadata = { title: "Become a creator | TNGO TV", alternates: { canonical: "/creators/sign-up" } };

/** Account creation uses the shared Clerk screen, then continues into creator onboarding. */
export default function CreatorSignUpPage() {
  return <AccountScreen mode="sign-up" returnTo={CREATOR_ONBOARDING_PATH} />;
}
