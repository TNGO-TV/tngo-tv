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
    <div className="storeLoyaltyRibbon" aria-label="TNGO Member Perks and Loyalty Points">
      <div className="tv-container">
        <div className="storeLoyaltyInner">
          <p className="storeLoyaltyText">
            <span className="storeLoyaltyPill">TNGO LOYALTY</span>
            {state.signedIn ? (
              <span>
                <strong>{state.balance.toLocaleString()} Loyalty Points</strong> available ·{" "}
                <strong>{state.memberDiscountPercent}% Member Discount</strong> +{" "}
                {state.pointsPerDollar} pts per $1 on every order.
              </span>
            ) : (
              <span>
                <strong>Open to everyone.</strong> TNGO Members save{" "}
                <strong>{state.memberDiscountPercent}%</strong> and earn{" "}
                <strong>{state.pointsPerDollar} Loyalty Points per $1</strong> on every purchase.
              </span>
            )}
          </p>
          {state.signedIn ? (
            <Link href="/shop/orders" className="storeLoyaltyLink">
              Orders &amp; Points →
            </Link>
          ) : (
            <Link href="/sign-up" className="storeLoyaltyLink">
              Join TNGO &amp; Save →
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
