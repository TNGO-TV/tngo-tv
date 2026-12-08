"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { PageHead } from "../ui/page-head";

function normalize(value: string) {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
}

/** /activate: the television code posts to the device authorisation API; once approved, the
 * page names the connected television. */
export default function ActivationForm({ initialCode }: { initialCode: string }) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [code, setCode] = useState(normalize(initialCode));
  const [approved, setApproved] = useState<{ deviceName: string; platform: string } | null>(null);

  const approve = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const userCode = normalize(String(new FormData(event.currentTarget).get("userCode") ?? ""));
    setCode(userCode);
    if (userCode.length !== 8) {
      setError("Enter the 8-character code.");
      return;
    }
    setWorking(true);
    setError("");
    setNeedsSignIn(false);
    try {
      const response = await fetch("/api/v1/device-authorizations/approve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userCode }),
      });
      const payload = (await response.json()) as {
        status?: string;
        message?: string;
        deviceName?: string;
        platform?: string;
      };
      if (!response.ok) {
        setNeedsSignIn(response.status === 401);
        throw new Error(
          typeof payload?.message === "string"
            ? payload.message
            : "The television could not be approved.",
        );
      }
      if (
        payload?.status !== "approved" ||
        typeof payload.deviceName !== "string" ||
        typeof payload.platform !== "string"
      ) {
        throw new Error("Approval could not be confirmed. Keep this code and try again.");
      }
      setApproved({ deviceName: payload.deviceName, platform: payload.platform });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The television could not be approved.");
    } finally {
      setWorking(false);
    }
  };

  return (
    <main id="main-content" className="tv-surface">
      <PageHead
        narrow
        eyebrow="TNGO TV"
        title="Connect your television."
        lede="Enter the code shown on your television to approve it for your account."
      />
      <section className="tv-section">
        <div className="tv-container tv-container--narrow grid gap-6">
          {approved ? (
            <div className="tv-panel" role="status">
              <h2 className="mb-2 text-xl font-bold">Device connected</h2>
              <p>{approved.deviceName} is approved. Return to the television.</p>
            </div>
          ) : (
            <form className="tv-panel tv-form" onSubmit={approve}>
              <label className="tv-field">
                Television code
                <input
                  className="tv-input tv-mono uppercase"
                  name="userCode"
                  value={code}
                  onChange={(event) => setCode(normalize(event.target.value))}
                  autoComplete="one-time-code"
                  inputMode="text"
                  maxLength={8}
                  required
                />
              </label>
              <div className="tv-actions">
                <button type="submit" className="tv-btn-lime" disabled={working}>
                  Approve television
                </button>
              </div>
            </form>
          )}
          {error ? (
            <p className="tv-status flex flex-wrap items-center gap-3" role="alert">
              {error}
              {needsSignIn ? (
                <Link
                  className="tv-btn-ghost"
                  href={`/sign-in?return_to=${encodeURIComponent(`/activate?code=${code}`)}`}
                >
                  Sign in
                </Link>
              ) : null}
            </p>
          ) : null}
        </div>
      </section>
    </main>
  );
}
