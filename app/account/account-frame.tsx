"use client";
import { useClerk } from "@clerk/react";
import { useEffect, useState } from "react";
import { billingAccountDestination } from "../../lib/auth/billing-return";
import "./account-redesign.css";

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
    <main id="main-content" className="tngo-acct-r1">
      <section className="ac-container py-10 lg:py-14">
        <header className="flex flex-wrap items-end justify-between gap-6 border-b border-[#262A30] pb-8">
          <div>
            <div className="ac-mono flex items-center gap-2 text-xs font-semibold tracking-wider text-[#C8E600]">
              <span className="h-2 w-2 rounded-full bg-[#C8E600]" aria-hidden="true" />
              <span>MEMBER ACCOUNT</span>
            </div>
            <h1 className="mt-2 text-3xl font-bold leading-[1.1] tracking-[-0.025em] text-white sm:text-5xl">
              {view.name || "TNGO member"}
            </h1>
            {view.email ? (
              <p className="ac-mono mt-2 text-sm text-[#9CA3AF]">{view.email}</p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span
              className="ac-mono inline-flex min-h-[40px] items-center border border-[#262A30] bg-[#141619] px-4 text-xs font-semibold uppercase tracking-wider text-[#C8E600]"
              aria-label="Signed in"
            >
              <span className="accountSessionLabel">Signed in</span>
            </span>
            <button
              type="button"
              className="ac-btn-ghost"
              aria-label="Sign out"
              disabled={!view.signOut}
              onClick={() => view.signOut?.()}
            >
              {view.error || "Sign out"}
            </button>
          </div>
        </header>

        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {ACCOUNT_DESTINATIONS.map((item) => (
            /* eslint-disable-next-line @next/next/no-html-link-for-pages */
            <a
              key={item.href}
              href={item.href}
              aria-label={item.label}
              className="group flex flex-col justify-between gap-4 border border-[#262A30] bg-[#141619] p-6 transition-colors hover:border-[#C8E600]"
            >
              <div>
                <span className="ac-mono text-xs font-semibold text-[#C8E600]">{item.code}</span>
                <h2 className="mt-2 text-xl font-bold text-white group-hover:text-[#C8E600]">
                  {item.label}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#9CA3AF]">{item.detail}</p>
              </div>
              <span className="ac-mono text-xs font-semibold uppercase tracking-wider text-[#C8E600]">
                Open →
              </span>
            </a>
          ))}
        </div>

        <section className="mt-8 flex flex-wrap items-center justify-between gap-4 border border-[#262A30] bg-[#141619] p-6">
          <div>
            <div className="ac-mono text-xs font-semibold uppercase tracking-wider text-[#C8E600]">
              BILLING &amp; BOOKINGS
            </div>
            <p className="mt-1 text-sm text-[#9CA3AF]">
              Quick access to invoices, instructor bookings, and advertising statements.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/account/invoices" className="ac-btn-ghost">
              Invoices
            </a>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/account/bookings" className="ac-btn-ghost">
              Bookings
            </a>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/account/advertising" className="ac-btn-ghost">
              Advertising
            </a>
          </div>
        </section>
      </section>
    </main>
  );
}

/** /account: signed-in member hub in matte broadcast charcoal. */
export function AccountFrame({ enabled, member }: { enabled: boolean; member: Member }) {
  return enabled ? <SessionAccountFrame member={member} /> : <AccountHub view={member} />;
}

function SessionAccountFrame({ member }: { member: Member }) {
  const { signOut } = useClerk();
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
