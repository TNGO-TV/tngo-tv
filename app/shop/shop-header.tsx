"use client";
import Link from "next/link";
import { FoundationsHeader } from "../foundations-header";
import { AccountNavigation, useAccountNavigationEnabled } from "../account/account-panel";

export function ShopHeader() {
  const enabled = useAccountNavigationEnabled();
  return (
    <FoundationsHeader
      accountNavigation={
        enabled ? (
          <AccountNavigation />
        ) : (
          <>
            <Link prefetch={false} data-tv-focus="" href="/sign-in?return_to=%2Faccount%2Forders">
              Sign in
            </Link>
            <Link prefetch={false} data-tv-focus="" className="join" href="/sign-up">
              Join TNGO
            </Link>
          </>
        )
      }
    />
  );
}
