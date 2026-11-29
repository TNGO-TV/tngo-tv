import { PAYWALL_ENFORCED } from "../../lib/domain/access";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { joinDestination, joinPath, joinReferrer } from "../../lib/auth/join";
import { MEMBERSHIP_PRICE_PENDING } from "../../lib/server/membership";
import { getAccess } from "../../lib/server/access";
import { AccountScreen } from "../account/account-screen";
import CommunityProfilePage from "../account/community/page";
import { JoinIntroductionFrame } from "./join-introduction-frame";
import { JoinFrame } from "./join-frame";
import "../invite/invite.css";
import { CheckoutButton } from "./checkout-button";
import joinStyles from "./join.css?inline";

export const dynamic = "force-dynamic";
export const metadata = PAYWALL_ENFORCED
  ? { title: "Join TNGO", referrer: "same-origin" as const }
  : { title: "Create an account | TNGO TV" };
const subline =
  "A paid membership for verified shooters. Follow brands, Bunker films and post your Flares.";

type JoinParams = {
  return_to?: string;
  verification?: string;
  checkout_return?: string;
  checkout_error?: string;
};

export default async function SignUpPage({ searchParams }: { searchParams: Promise<JoinParams> }) {
  const params = await searchParams;
  // Invitations and device activation must finish their own identity handoffs.
  if (
    !PAYWALL_ENFORCED ||
    params.return_to === "/invite/accept" ||
    /^\/activate(?:[?#]|$)/.test(params.return_to ?? "")
  )
    return <AccountScreen mode="sign-up" returnTo={params.return_to} />;
  return (
    <>
      <style>{joinStyles}</style>
      {await renderJoin(params)}
    </>
  );
}

async function renderJoin(params: JoinParams) {
  const destination =
    params.return_to === undefined
      ? joinReferrer((await headers()).get("referer"))
      : joinDestination(params.return_to);
  const resume = joinPath(destination);
  const { user, level } = await getAccess();
  if (!user)
    return (
      <JoinIntroductionFrame title="Join TNGO" description={subline}>
        <AccountScreen mode="sign-up" returnTo={resume} />
      </JoinIntroductionFrame>
    );
  if (level === "member_unverified") {
    const community = "/account/community?" + new URLSearchParams({ join_return_to: destination });
    if (params.checkout_return === "1")
      return (
        <JoinFrame title="Verify your membership">
          <p>Every TNGO member is verified. It keeps out bots and faceless accounts.</p>
          <a className="invitationButton" href={community}>
            Start verification
          </a>
        </JoinFrame>
      );
    if (params.verification !== "1") redirect(community);
    return (
      <JoinIntroductionFrame
        title="Verify your membership"
        description="Every TNGO member is verified. It keeps out bots and faceless accounts."
        continueTo={resume}
      >
        <CommunityProfilePage />
      </JoinIntroductionFrame>
    );
  }
  const member = level === "member";
  return (
    <JoinFrame title={member ? "Welcome to TNGO" : "Join TNGO"}>
      {member ? (
        <>
          <p>You&apos;re verified. Welcome to TNGO.</p>
          <a className="invitationButton" href={destination}>
            Continue
          </a>
        </>
      ) : (
        <>
          <p>{subline}</p>
          {MEMBERSHIP_PRICE_PENDING ? (
            <p role="status">Membership opens soon.</p>
          ) : (
            <CheckoutButton destination={destination} />
          )}
          {params.checkout_error && !MEMBERSHIP_PRICE_PENDING && (
            <p role="alert">
              {params.checkout_error === "closed"
                ? "Membership opens soon."
                : "Something went wrong on our side. Try again in a moment."}
            </p>
          )}
          {params.checkout_return === "1" && <a href={resume}>Continue</a>}
        </>
      )}
    </JoinFrame>
  );
}
