"use client";

import React, { useSyncExternalStore } from "react";
import Link from "next/link";
import type { FflDealerRecord } from "../../lib/domain/ffl-directory";

const SELECTED_FFL_KEY = "tngo_selected_ffl";
const fflListeners = new Set<() => void>();

function subscribeSelectedFfl(listener: () => void) {
  fflListeners.add(listener);
  if (typeof window !== "undefined") {
    window.addEventListener("storage", listener);
  }
  return () => {
    fflListeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", listener);
    }
  };
}

function readSelectedFflRaw(): string {
  try {
    return window.localStorage.getItem(SELECTED_FFL_KEY) ?? "";
  } catch {
    return "";
  }
}

function serverSnapshot(): string {
  return "";
}

function parseSelectedFfl(raw: string): FflDealerRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<FflDealerRecord>;
    if (
      parsed &&
      typeof parsed.licenseNumber === "string" &&
      typeof parsed.businessName === "string"
    ) {
      return parsed as FflDealerRecord;
    }
  } catch {
    // Ignore malformed storage
  }
  return null;
}

export function SelectedFflBanner() {
  const raw = useSyncExternalStore(subscribeSelectedFfl, readSelectedFflRaw, serverSnapshot);
  const dealer = parseSelectedFfl(raw);

  function clearSelection() {
    try {
      window.localStorage.removeItem(SELECTED_FFL_KEY);
    } catch {
      // Ignore storage restrictions
    }
    for (const listener of fflListeners) listener();
  }

  return (
    <div className="tv-container pt-6">
      <div className="si-pdpTrustBanner !my-0">
        {dealer ? (
          <>
            <div>
              <p className="si-pdpTrustTitle">
                Preferred Local FFL Selected: {dealer.dbaName || dealer.businessName}
              </p>
              <p className="si-pdpTrustCopy">
                {dealer.street ? `${dealer.street}, ` : ""}
                {dealer.city}, {dealer.state} {dealer.zip}
                {dealer.phone ? ` · ${dealer.phone}` : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/shop/dealers" className="si-pdpTrustLink">
                Change FFL
              </Link>
              <button
                type="button"
                onClick={clearSelection}
                className="si-pill cursor-pointer"
                data-active="false"
              >
                Clear
              </button>
            </div>
          </>
        ) : (
          <>
            <div>
              <p className="si-pdpTrustTitle">Buying a Firearm? Pick Your Preferred Local FFL</p>
              <p className="si-pdpTrustCopy">
                Optics, gear, and TNGO Collabs ship straight to your door. For firearms, choose your
                local licensed dealer on our interactive map and we verify their FFL for you.
              </p>
            </div>
            <Link href="/shop/dealers" className="si-pdpTrustLink">
              Find Local FFL Dealer →
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
