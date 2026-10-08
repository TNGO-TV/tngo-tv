"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";

function normalize(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
}

function format(value: string) {
  const clean = normalize(value);
  return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

export default function ActivationForm({ initialCode }: { initialCode: string }) {
  const [code, setCode] = useState(format(initialCode));
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [approved, setApproved] = useState<{ deviceName: string; platform: string } | null>(null);

  const approve = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWorking(true);
    setError("");
    setNeedsSignIn(false);
    try {
      const response = await fetch("/api/v1/device-authorizations/approve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userCode: code }),
      });
      const payload = (await response.json()) as {
        status?: string;
        message?: string;
        deviceName?: string;
        platform?: string;
      };
      if (!response.ok) {
        setNeedsSignIn(response.status === 401);
        throw new Error(typeof payload?.message === "string" ? payload.message : "The television could not be approved.");
      }
      if (payload?.status !== "approved" || typeof payload.deviceName !== "string" || typeof payload.platform !== "string") {
        throw new Error("Approval could not be confirmed. Keep this code and try again.");
      }
      setApproved({
        deviceName: payload.deviceName ?? "TNGO television",
        platform: payload.platform ?? "television",
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The television could not be approved.");
    } finally {
      setWorking(false);
    }
  };

  return (
    <main className="activateShell">
      <Link className="activateBrand" href="/" aria-label="TNGO TV home">
        <img src="/branding/tngo-white.png" alt="TNGO" />
        <span>TV</span>
      </Link>

      <section className="activateCard">
        {approved ? (
          <div className="activateSuccess" role="status">
            <span className="successMark">✓</span>
            <p className="activateKicker">DEVICE CONNECTED</p>
            <h1>Your television is ready.</h1>
            <p>
              <b>{approved.deviceName}</b> has been approved. Return to the television and TNGO will load the private catalogue.
            </p>
            <Link className="activateAction" href="/tv">Open living-room test</Link>
          </div>
        ) : (
          <>
            <p className="activateKicker">SECURE TV SIGN-IN</p>
            <h1>Connect your television.</h1>
            <p className="activateIntro">
              Enter the code shown on the TNGO TV screen. Only approve a television you can see and control.
              {" "}Television approval currently requires a platform owner account.
            </p>
            <form onSubmit={approve}>
              <label htmlFor="television-code">Television code</label>
              <input
                id="television-code"
                value={code}
                onChange={(event) => setCode(format(event.target.value))}
                inputMode="text"
                autoComplete="one-time-code"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="XXXX-XXXX"
                maxLength={9}
                autoFocus
                required
                disabled={working}
              />
              {error && <div className="activateError" role="alert">{error}</div>}
              {needsSignIn && <Link href={`/sign-in?return_to=${encodeURIComponent(`/activate?code=${normalize(code)}`)}`}>Sign in as a platform owner to continue</Link>}
              <button type="submit" disabled={normalize(code).length !== 8 || working}>
                {working ? "Approving…" : "Approve television"}
              </button>
            </form>
            <p className="activateFoot">
              This approval creates a device-only viewing credential. It cannot access Studio, change content or manage your account.
            </p>
          </>
        )}
      </section>
    </main>
  );
}
