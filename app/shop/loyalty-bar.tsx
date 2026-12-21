"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

type LoyaltyState = {
  signedIn: boolean;
  balance: number;
  memberDiscountPercent: number;
  pointsPerDollar: number;
};

export function LoyaltyBar() {
  const [state, setState] = useState<LoyaltyState>({
    signedIn: false,
    balance: 0,
    memberDiscountPercent: 10,
    pointsPerDollar: 10,
  });

  useEffect(() => {
    let active = true;
    fetch("/api/shop/loyalty", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<LoyaltyState>) : null))
      .then((data) => {
        if (active && data) setState(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="storeLoyaltyRibbon" aria-label="TNGO member prices and points">
      <div className="tv-container">
        <div className="storeLoyaltyInner">
          <p className="storeLoyaltyText">
            <span className="storeLoyaltyPill">Members</span>
            {state.signedIn ? (
              <span>
                <strong>{state.balance.toLocaleString()} points</strong> available ·{" "}
                <strong>{state.memberDiscountPercent}% member discount</strong> ·{" "}
                {state.pointsPerDollar} points per $1
              </span>
            ) : (
              <span>
                Anyone can buy. TNGO members pay {state.memberDiscountPercent}% less and earn{" "}
                {state.pointsPerDollar} points per $1.
              </span>
            )}
          </p>
          {state.signedIn ? (
            <Link href="/shop/orders" className="storeLoyaltyLink">
              Orders and points
            </Link>
          ) : (
            <Link href="/sign-up" className="storeLoyaltyLink">
              Join TNGO
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
