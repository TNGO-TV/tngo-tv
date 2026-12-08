import { getD1 } from "../../db";
import { requireCustomerUser } from "../customer-auth";
import { SiteHeader } from "../site-header";
import { welcomeState } from "../../lib/server/welcome-state";
import { WelcomeView } from "./welcome-view";
import "../access-kit/access.css";
import "./welcome.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Welcome | TNGO TV", robots: { index: false, follow: false } };

/** Where an invited member lands after accepting: what TNGO is and how to finish joining. */
export default async function WelcomePage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string }>;
}) {
  const user = await requireCustomerUser("/welcome");
  const state = await welcomeState(getD1(), user.accountUserId);
  const name = (user.fullName ?? user.displayName ?? "").trim();
  const firstName = name.includes("@") ? "" : (name.split(/\s+/)[0] ?? "");
  return (
    <>
      <SiteHeader foundations />
      <WelcomeView
        firstName={firstName.length <= 40 ? firstName : ""}
        state={state}
        checkoutReturn={(await searchParams).checkout === "return"}
      />
    </>
  );
}
