"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

const subscribeToHydration = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

const AGE_STORAGE_KEY = "tngo-age-confirmed";

export function useTngoAgeGate() {
  const [accepted, setAccepted] = useState(false);
  useEffect(() => {
    let frame: number | null = null;
    try {
      if (window.sessionStorage.getItem(AGE_STORAGE_KEY) === "yes") {
        frame = window.requestAnimationFrame(() => setAccepted(true));
      }
    } catch {
      // Hardened browser storage can be unavailable; acceptance still works in memory.
    }
    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, []);

  const accept = () => {
    try {
      window.sessionStorage.setItem(AGE_STORAGE_KEY, "yes");
    } catch {
      // Keep in-memory acceptance when session storage is unavailable.
    }
    setAccepted(true);
  };

  return { accepted, accept };
}

export function TngoAgeGate({ accepted, onAccept }: { accepted: boolean; onAccept: () => void }) {
  // Do not accept clicks before React can handle them.
  const interactive = useSyncExternalStore(subscribeToHydration, clientReady, serverReady);
  if (accepted) return null;
  return (
    <div className="age" role="dialog" aria-modal="true" aria-labelledby="tngo-age-heading">
      <div className="ageCard">
        <img className="ageLogo" src="/tngo-logo.png" alt="TNGO" />
        <p className="eyebrow">INDEPENDENT FIREARMS MEDIA</p>
        <h1 id="tngo-age-heading">Built for Freedom.<br />Built for Independence.<br />Built for Shooters.</h1>
        <p>TNGO TV contains firearms-related media and is intended for viewers aged 18 and older. It does not facilitate firearm or ammunition sales.</p>
        <button type="button" disabled={!interactive} onClick={onAccept}>I am 18 or older <b>→</b></button>
        <small>By entering, you agree to responsible-use and community standards.</small>
      </div>
    </div>
  );
}

export function AgeGateBoundary() {
  const { accepted, accept } = useTngoAgeGate();
  return <TngoAgeGate accepted={accepted} onAccept={accept} />;
}
