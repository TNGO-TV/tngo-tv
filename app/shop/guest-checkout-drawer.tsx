"use client";
import { useState } from "react";
import { shopMoney } from "../../lib/domain/shop-money";

type Props = {
  productId: string;
  productTitle: string;
  priceMinor: number;
  currency: string;
  disabled: boolean;
};

type Receipt = {
  reference: string;
  provider: string;
  status: string;
  subtotalMinor: number;
  currency: string;
};

export function GuestCheckoutDrawer({
  productId,
  productTitle,
  priceMinor,
  currency,
  disabled,
}: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [addressLine1, setAddressLine1] = useState("");
  const [addressLine2, setAddressLine2] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [fflChoice, setFflChoice] = useState("");
  const [idVerifiedConfirmed, setIdVerifiedConfirmed] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/shop/guest-checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          productId,
          quantity: 1,
          fullName,
          email,
          phone,
          addressLine1,
          addressLine2,
          city,
          state,
          postalCode,
          fflChoice,
          idVerifiedConfirmed,
        }),
      });
      const data = (await response.json()) as Receipt & { message?: string; error?: string };
      if (!response.ok) {
        setError(data.message || "Please check your details and try again.");
        return;
      }
      setReceipt(data);
    } catch {
      setError("Checkout could not be reached. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (receipt) {
    return (
      <div className="storeGuestReceipt" role="status">
        <p className="storeConciergeTitle">ORDER REQUEST RECORDED · {receipt.reference}</p>
        <strong>We have your reservation for {productTitle}</strong>
        <p>
          Total: <strong>{shopMoney(receipt.subtotalMinor, receipt.currency)}</strong>. Our 2A
          fulfillment desk will confirm delivery and any FFL transfer details via{" "}
          <strong>{email}</strong>.
        </p>
      </div>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        className="storeBtnGhost"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        Buy as Public Visitor
      </button>
    );
  }

  return (
    <form className="storeGuestBox" onSubmit={submit} aria-label="Public visitor checkout">
      <div className="flex items-center justify-between gap-4">
        <p className="storeConciergeTitle">
          Direct Visitor Checkout · {shopMoney(priceMinor, currency)}
        </p>
        <button type="button" className="storeLoyaltyLink" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>

      {error ? (
        <p className="storeGuestAlert" role="alert">
          {error}
        </p>
      ) : null}

      <div className="storeGuestGrid">
        <div className="storeGuestField full">
          <label htmlFor="guest-name">Full name</label>
          <input
            id="guest-name"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Your legal name"
          />
        </div>
        <div className="storeGuestField">
          <label htmlFor="guest-email">Email</label>
          <input
            id="guest-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </div>
        <div className="storeGuestField">
          <label htmlFor="guest-phone">Phone number</label>
          <input
            id="guest-phone"
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="(555) 234-5678"
          />
        </div>
        <div className="storeGuestField full">
          <label htmlFor="guest-addr1">Street address</label>
          <input
            id="guest-addr1"
            required
            value={addressLine1}
            onChange={(e) => setAddressLine1(e.target.value)}
            placeholder="Street address"
          />
        </div>
        <div className="storeGuestField full">
          <label htmlFor="guest-addr2">Apartment / Suite (optional)</label>
          <input
            id="guest-addr2"
            value={addressLine2}
            onChange={(e) => setAddressLine2(e.target.value)}
            placeholder="Suite, unit, or building"
          />
        </div>
        <div className="storeGuestField">
          <label htmlFor="guest-city">City</label>
          <input id="guest-city" required value={city} onChange={(e) => setCity(e.target.value)} />
        </div>
        <div className="storeGuestField">
          <label htmlFor="guest-state">State</label>
          <input
            id="guest-state"
            required
            value={state}
            onChange={(e) => setState(e.target.value)}
            placeholder="TX"
          />
        </div>
        <div className="storeGuestField">
          <label htmlFor="guest-zip">ZIP / Postal code</label>
          <input
            id="guest-zip"
            required
            value={postalCode}
            onChange={(e) => setPostalCode(e.target.value)}
          />
        </div>
        <div className="storeGuestField">
          <label htmlFor="guest-ffl">Preferred nearest FFL (if applicable)</label>
          <input
            id="guest-ffl"
            value={fflChoice}
            onChange={(e) => setFflChoice(e.target.value)}
            placeholder="Dealer name or ZIP"
          />
        </div>
      </div>

      <label className="storeGuestCheck">
        <input
          type="checkbox"
          checked={idVerifiedConfirmed}
          onChange={(e) => setIdVerifiedConfirmed(e.target.checked)}
        />
        <span>
          I confirm I am 18+ and happy to complete standard ID verification when required for
          delivery or FFL pickup.
        </span>
      </label>

      <button type="submit" className="storeBtnPrimary" disabled={busy}>
        {busy ? "Submitting…" : `Complete Visitor Checkout · ${shopMoney(priceMinor, currency)}`}
      </button>
    </form>
  );
}
