"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { shopMoney } from "../../../lib/domain/shop-money";
import { US_STATE_JOURNEYS, getStateJourney } from "../../../lib/domain/shop-state-journey";
import type { FflDealerRecord } from "../../../lib/domain/ffl-directory";
import "./checkout.css";

const SELECTED_FFL_KEY = "tngo_selected_ffl";

type CartItem = {
  product_id: string;
  quantity: number;
  title: string;
  slug: string;
  price_minor: number;
  currency: string;
};

type CheckoutReceipt = {
  orderId: string;
  reference: string;
  amountMinor: number;
  discountMinor: number;
  loyaltyPointsEarned: number;
  receiptUrl: string;
};

function subscribeStorage(listener: () => void) {
  if (typeof window !== "undefined") window.addEventListener("storage", listener);
  return () => {
    if (typeof window !== "undefined") window.removeEventListener("storage", listener);
  };
}

function readFflRaw(): string {
  try {
    return window.localStorage.getItem(SELECTED_FFL_KEY) ?? "";
  } catch {
    return "";
  }
}

function parseFfl(raw: string): FflDealerRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<FflDealerRecord>;
    if (parsed?.licenseNumber && parsed?.businessName) return parsed as FflDealerRecord;
  } catch {
    // Ignore malformed storage
  }
  return null;
}

export function CheckoutClient() {
  const fflRaw = useSyncExternalStore(subscribeStorage, readFflRaw, () => "");
  const selectedFfl = parseFfl(fflRaw);

  const [items, setItems] = useState<CartItem[]>([]);
  const [loadingCart, setLoadingCart] = useState(true);
  const [cartError, setCartError] = useState("");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [street, setStreet] = useState("");
  const [city, setCity] = useState("");
  const [stateCode, setStateCode] = useState("TX");
  const [zip, setZip] = useState("");
  const [ageConfirmed, setAgeConfirmed] = useState(true);
  const [scenario, setScenario] = useState<"approve" | "decline">("approve");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<CheckoutReceipt | null>(null);
  const [idempotencyKey] = useState(() =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? `sbx_${crypto.randomUUID()}`
      : `sbx_${Date.now()}`,
  );

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/shop/cart", { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        if (res.status === 401) {
          setCartError("Sign in to your TNGO account to view your cart and complete checkout.");
          return;
        }
        if (!res.ok) {
          setCartError("Could not load your cart. Please refresh.");
          return;
        }
        const data = (await res.json()) as { items?: CartItem[] };
        if (!controller.signal.aborted) {
          setItems(data.items ?? []);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setCartError("Could not load your cart.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingCart(false);
      });
    return () => controller.abort();
  }, []);

  const retailSubtotalMinor = items.reduce((sum, i) => sum + i.price_minor * i.quantity, 0);
  const payableMinor =
    retailSubtotalMinor > 0 ? Math.max(1, Math.round(retailSubtotalMinor * 0.9)) : 0;
  const discountMinor = Math.max(0, retailSubtotalMinor - payableMinor);
  const loyaltyPointsEarned = Math.floor((payableMinor / 100) * 10);
  const stateJourney = getStateJourney(stateCode);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/shop/checkout/sandbox", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fullName,
          email,
          phone,
          street,
          city,
          state: stateCode,
          zip,
          ageConfirmed,
          sandboxScenario: scenario,
          idempotencyKey,
          fflDealer: selectedFfl
            ? {
                licenseNumber: selectedFfl.licenseNumber,
                businessName: selectedFfl.businessName,
                dbaName: selectedFfl.dbaName,
                city: selectedFfl.city,
                state: selectedFfl.state,
                zip: selectedFfl.zip,
              }
            : null,
        }),
      });
      const data = (await res.json()) as Partial<CheckoutReceipt> & { message?: string };
      if (!res.ok || !data.orderId) {
        setError(data.message || "Checkout could not be completed. Please review your details.");
        return;
      }
      setReceipt({
        orderId: data.orderId,
        reference: data.reference ?? "",
        amountMinor: data.amountMinor ?? payableMinor,
        discountMinor: data.discountMinor ?? discountMinor,
        loyaltyPointsEarned: data.loyaltyPointsEarned ?? loyaltyPointsEarned,
        receiptUrl: data.receiptUrl ?? `/shop/orders/${encodeURIComponent(data.orderId)}`,
      });
    } catch {
      setError("Network error while contacting TNGO Group Pay Sandbox. Please retry.");
    } finally {
      setSubmitting(false);
    }
  }

  if (receipt) {
    return (
      <main id="main-content" className="chk-page">
        <div className="tv-container">
          <div className="chk-successCard" role="status">
            <span className="chk-sandboxPill">SANDBOX ORDER CONFIRMED</span>
            <h1 className="chk-h1 mt-4">Order Placed &amp; Tracked.</h1>
            <p className="mt-2 text-sm text-[#4f5751]">
              Order <strong>{receipt.orderId}</strong> · Gateway Reference{" "}
              <strong>{receipt.reference || "TNGO-SBX"}</strong>
            </p>
            <div className="chk-pointsRow">
              Paid {shopMoney(receipt.amountMinor, "usd")} (Saved{" "}
              {shopMoney(receipt.discountMinor, "usd")} TNGO Member Discount) · Credited{" "}
              <strong>+{receipt.loyaltyPointsEarned.toLocaleString()} Loyalty Points</strong>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href={receipt.receiptUrl}
                className="chk-payBtn !mt-0 !w-auto inline-flex items-center px-6 no-underline"
              >
                View Order Receipt →
              </Link>
              <Link
                href="/shop"
                className="inline-flex min-h-[48px] items-center rounded-lg border border-[#cfc9bc] px-5 text-xs font-bold uppercase tracking-wider text-[#0e110f] no-underline"
              >
                Back to Store
              </Link>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main id="main-content" className="chk-page">
      <div className="tv-container">
        <header className="chk-header">
          <div>
            <p className="chk-eyebrow">SHOP.TNGO.TV // SECURE CHECKOUT</p>
            <h1 className="chk-h1">Checkout &amp; Pay</h1>
          </div>
          <span className="chk-sandboxPill">TNGO Group Pay · Sandbox Mode</span>
        </header>

        {cartError ? (
          <div className="chk-card">
            <p className="text-sm font-bold text-[#0e110f]">{cartError}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                href="/sign-in?redirect_url=/shop/checkout"
                className="chk-payBtn !mt-0 !w-auto inline-flex items-center px-6 no-underline"
              >
                Sign In to Checkout →
              </Link>
              <Link
                href="/shop"
                className="inline-flex min-h-[44px] items-center rounded-lg border border-[#cfc9bc] px-5 text-xs font-bold uppercase text-[#0e110f] no-underline"
              >
                Browse Store
              </Link>
            </div>
          </div>
        ) : loadingCart ? (
          <div className="chk-card">
            <p className="text-sm text-[#4f5751]">Loading your cart…</p>
          </div>
        ) : items.length === 0 ? (
          <div className="chk-card">
            <p className="text-base font-extrabold text-[#0e110f]">Your bag is currently empty.</p>
            <p className="mt-1 text-sm text-[#4f5751]">
              Add any item from the store to test the full Add-to-Cart → Checkout → Sandbox Pay
              flow.
            </p>
            <div className="mt-4">
              <Link
                href="/shop"
                className="chk-payBtn !mt-0 !w-auto inline-flex items-center px-6 no-underline"
              >
                Explore Store →
              </Link>
            </div>
          </div>
        ) : (
          <form className="chk-grid" onSubmit={(e) => void handleSubmit(e)}>
            <div className="chk-col">
              {/* STEP 1: CONTACT & SHIPPING */}
              <section className="chk-card" aria-label="Contact and shipping details">
                <div className="chk-stepHead">
                  <span className="chk-stepNum">01</span>
                  <h2 className="chk-stepTitle">Contact &amp; Shipping Address</h2>
                </div>

                <div className="chk-fields chk-fieldsTwo">
                  <label className="chk-label">
                    Full Name
                    <input
                      required
                      type="text"
                      className="chk-input"
                      placeholder="Jordan Mercer"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                  </label>
                  <label className="chk-label">
                    Email Address
                    <input
                      required
                      type="email"
                      className="chk-input"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>
                </div>

                <div className="chk-fields chk-fieldsTwo mt-3">
                  <label className="chk-label">
                    Phone Number
                    <input
                      type="tel"
                      className="chk-input"
                      placeholder="(512) 555-0199"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </label>
                  <label className="chk-label">
                    Street Address
                    <input
                      required
                      type="text"
                      className="chk-input"
                      placeholder="100 Congress Ave"
                      value={street}
                      onChange={(e) => setStreet(e.target.value)}
                    />
                  </label>
                </div>

                <div className="chk-fields chk-fieldsThree mt-3">
                  <label className="chk-label">
                    City
                    <input
                      required
                      type="text"
                      className="chk-input"
                      placeholder="Austin"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                    />
                  </label>
                  <label className="chk-label">
                    State
                    <select
                      className="chk-input"
                      value={stateCode}
                      onChange={(e) => setStateCode(e.target.value)}
                    >
                      {US_STATE_JOURNEYS.map((st) => (
                        <option key={st.code} value={st.code}>
                          {st.name} ({st.code})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="chk-label">
                    ZIP Code
                    <input
                      required
                      type="text"
                      inputMode="numeric"
                      maxLength={5}
                      className="chk-input"
                      placeholder="78701"
                      value={zip}
                      onChange={(e) => setZip(e.target.value.replace(/\D/g, "").slice(0, 5))}
                    />
                  </label>
                </div>

                <div className="chk-stateHint">
                  <strong>
                    {stateJourney.name} · {stateJourney.pickupBadge}:
                  </strong>{" "}
                  {stateJourney.pickupDetail}
                </div>

                <label className="chk-ageCheck">
                  <input
                    type="checkbox"
                    checked={ageConfirmed}
                    onChange={(e) => setAgeConfirmed(e.target.checked)}
                  />
                  <span>
                    I confirm I meet the legal age requirement (18+ for long guns/gear, 21+ for
                    handguns/frames) and all shipping details are accurate.
                  </span>
                </label>
              </section>

              {/* STEP 2: LOCAL FFL SELECTION */}
              <section className="chk-card" aria-label="Local FFL delivery selection">
                <div className="chk-stepHead">
                  <span className="chk-stepNum">02</span>
                  <h2 className="chk-stepTitle">Local FFL Dealer (For Firearms)</h2>
                </div>

                <div className="chk-fflBox">
                  {selectedFfl ? (
                    <div>
                      <p className="chk-fflTitle">
                        {selectedFfl.dbaName || selectedFfl.businessName}
                      </p>
                      <p className="chk-fflSub">
                        {selectedFfl.street ? `${selectedFfl.street}, ` : ""}
                        {selectedFfl.city}, {selectedFfl.state} {selectedFfl.zip} · Lic{" "}
                        {selectedFfl.licenseNumber}
                      </p>
                    </div>
                  ) : (
                    <div>
                      <p className="chk-fflTitle">No FFL dealer selected yet</p>
                      <p className="chk-fflSub">
                        Not required for optics, gear, apparel, or TNGO Collab kits. Required if
                        your order includes a firearm.
                      </p>
                    </div>
                  )}
                  <Link
                    href="/shop/dealers"
                    className="inline-flex min-h-[38px] items-center rounded-lg bg-[#0e110f] px-4 text-[11px] font-bold uppercase tracking-wider text-[#c8e600] no-underline"
                  >
                    {selectedFfl ? "Change FFL Dealer" : "Choose Local FFL →"}
                  </Link>
                </div>
              </section>

              {/* STEP 3: TNGO GROUP PAY SANDBOX */}
              <section className="chk-card" aria-label="TNGO Group Pay Sandbox">
                <div className="chk-stepHead">
                  <span className="chk-stepNum">03</span>
                  <h2 className="chk-stepTitle">TNGO Group Pay (Sandbox Test)</h2>
                </div>

                <div className="chk-gatewayCard">
                  <div className="chk-cardPreview">
                    <span>TOKENIZED SANDBOX CARD · •••• •••• •••• 4242</span>
                    <span className="text-[#c8e600]">NO REAL CHARGE</span>
                  </div>
                  <p className="m-0 text-xs leading-relaxed text-white/75">
                    Strictly isolated from Stripe. Test both approved and declined outcomes right
                    now — once the TNGO Group 2A gateway endpoint &amp; key go live, this exact
                    checkout switches over seamlessly.
                  </p>
                  <div className="chk-scenarioRow" role="group" aria-label="Sandbox test outcome">
                    <button
                      type="button"
                      className="chk-scenarioBtn"
                      data-active={scenario === "approve" ? "true" : "false"}
                      onClick={() => setScenario("approve")}
                    >
                      Simulate Approved Payment
                    </button>
                    <button
                      type="button"
                      className="chk-scenarioBtn"
                      data-active={scenario === "decline" ? "true" : "false"}
                      onClick={() => setScenario("decline")}
                    >
                      Simulate Declined Card
                    </button>
                  </div>
                </div>
              </section>
            </div>

            {/* RIGHT: STICKY ORDER SUMMARY */}
            <aside className="chk-summaryCard" aria-label="Order summary">
              <p className="chk-eyebrow">ORDER SUMMARY</p>
              <ul className="chk-lineItems">
                {items.map((item) => (
                  <li key={item.product_id} className="chk-lineItem">
                    <span>
                      <strong>{item.quantity}×</strong> {item.title}
                    </span>
                    <span className="font-bold">
                      {shopMoney(item.price_minor * item.quantity, item.currency)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="chk-totals">
                <div className="chk-totalRow">
                  <span>Retail Subtotal</span>
                  <span>{shopMoney(retailSubtotalMinor, "usd")}</span>
                </div>
                <div className="chk-totalRow">
                  <span>TNGO Member Discount (10%)</span>
                  <span className="font-bold text-[#3a4612]">
                    -{shopMoney(discountMinor, "usd")}
                  </span>
                </div>
                <div className="chk-totalRow">
                  <span>Insured Shipping</span>
                  <span>Included</span>
                </div>
                <div className="chk-totalRowGrand">
                  <span>Total</span>
                  <span>{shopMoney(payableMinor, "usd")}</span>
                </div>
              </div>

              <div className="chk-pointsRow">
                You will earn{" "}
                <strong>+{loyaltyPointsEarned.toLocaleString()} TNGO Loyalty Points</strong> on this
                order.
              </div>

              <button type="submit" className="chk-payBtn" disabled={submitting}>
                {submitting
                  ? "Authorizing Sandbox Payment…"
                  : `Pay ${shopMoney(payableMinor, "usd")} (Sandbox)`}
              </button>

              {error ? (
                <p className="chk-error" role="alert">
                  {error}
                </p>
              ) : null}
            </aside>
          </form>
        )}
      </div>
    </main>
  );
}
