"use client";
import { useTrigger } from "./trigger-session";
import { useEffect, useState } from "react";
import { billingAccountDestination } from "../../lib/auth/billing-return";

import Link from "next/link";
import { AccountOverview } from "./account-overview";

type Member = { name: string; email: string };
type View = Member & { signOut?: () => void; error?: string };

const ACCOUNT_DESTINATIONS = [
  {
    code: "01",
    label: "My learning",
    href: "/academy/library",
    detail: "Enrolled TNGO Academy courses, progress, and completion records.",
  },
  {
    code: "02",
    label: "Bunker",
    href: "/social/bunker",
    detail: "Your private saved items, Flares, and community activity.",
  },
  {
    code: "03",
    label: "Settings",
    href: "/account/settings",
    detail: "Profile, email notifications, privacy controls, and password management.",
  },
  {
    code: "04",
    label: "Orders",
    href: "/account/orders",
    detail: "TNGO Shop purchases, order statuses, and receipts.",
  },
  {
    code: "05",
    label: "Billing & membership",
    href: "/account/billing",
    detail: "Manage your TNGO membership, creator subscriptions, and invoices.",
  },
  {
    code: "06",
    label: "Community profile",
    href: "/account/community",
    detail: "Display name, shooting interests, and member verification status.",
  },
] as const;

function AccountHub({ view }: { view: View }) {
  return (
    <main className="execMain tv-surface tv-surface-light" id="main-content">
      <header className="execHeader">
        <div>
          <h1>{view.name || "TNGO member"}</h1>
          <p>Learning, purchases and membership.</p>
        </div>
        <div className="execActions">
          <Link href="/account/settings">Account settings</Link>
          <button
            type="button"
            aria-label="Sign out"
            disabled={!view.signOut}
            onClick={() => view.signOut?.()}
          >
            {view.error || "Sign out"}
          </button>
        </div>
      </header>
      <AccountOverview />
      <div className="execReports">
        {ACCOUNT_DESTINATIONS.map((item) => (
          <section className="execPanel" key={item.href}>
            <h2>{item.label}</h2>
            <p>{item.detail}</p>
            <div className="execActions">
              <Link href={item.href} aria-label={item.label}>
                Open {item.label} →
              </Link>
            </div>
          </section>
        ))}
      </div>
      <p className="accountSessionLabel">Signed in{view.email ? ` as ${view.email}` : ""}</p>
    </main>
  );
}

/** /account: signed-in member hub in matte broadcast charcoal. */
export function AccountFrame({ enabled, member }: { enabled: boolean; member: Member }) {
  return enabled ? <SessionAccountFrame member={member} /> : <AccountHub view={member} />;
}

function SessionAccountFrame({ member }: { member: Member }) {
  const { signOut } = useTrigger();
  const [error, setError] = useState("");
  useEffect(() => {
    const target = billingAccountDestination(window.location.search);
    if (target) window.location.replace(target);
  }, []);
  const view: View = {
    ...member,
    error,
    signOut: () =>
      void signOut({ redirectUrl: "/sign-in" }).catch(() => setError("Sign out unavailable")),
  };
  return (
    <div className="ph-mask">
      <AccountHub view={view} />
    </div>
  );
}
