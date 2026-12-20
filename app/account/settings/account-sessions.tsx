"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { accountSubjectScope } from "../../../lib/domain/account-scope";
import "./account-sessions.css";
type Session = {
  id: string;
  device: string | null;
  createdAt: string | null;
  lastActiveAt: string | null;
  expiresAt: string | null;
  current: boolean;
};
export function AccountSessions({ accountId }: { accountId: string }) {
  const [snapshot, setSnapshot] = useState<{ accountId: string; sessions: Session[] } | null>(null);
  const [notice, setNotice] = useState<{ accountId: string; text: string } | null>(null);
  const [busy, setBusy] = useState<{ accountId: string; id: string } | null>(null);
  const [refresh, setRefresh] = useState(0);
  const active = useRef(accountId);
  useLayoutEffect(() => {
    active.current = accountId;
    return () => {
      active.current = "";
    };
  }, [accountId]);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const scope = await accountSubjectScope(accountId);
        if (controller.signal.aborted) return;
        const response = await fetch("/api/account/sessions", {
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
          headers: { "x-tngo-account-scope": scope },
        });
        if (!response.ok) throw new Error();
        const value = (await response.json()) as { scope?: unknown; sessions?: Session[] };
        if (value.scope !== scope || !Array.isArray(value.sessions)) throw new Error();
        if (!controller.signal.aborted) {
          setSnapshot({ accountId, sessions: value.sessions });
          setNotice(null);
        }
      } catch {
        if (!controller.signal.aborted) {
          setSnapshot(null);
          setNotice({ accountId, text: "Active devices are unavailable. Please retry." });
        }
      }
    })();
    return () => controller.abort();
  }, [accountId, refresh]);
  async function revoke(id: string) {
    if (busy?.accountId === accountId) return;
    const owner = accountId;
    setBusy({ accountId: owner, id });
    try {
      const scope = await accountSubjectScope(owner);
      if (active.current !== owner) return;
      const response = await fetch(`/api/account/sessions/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "x-tngo-account-scope": scope },
      });
      if (!response.ok) throw new Error();
      const result = (await response.json()) as {
        revoked?: unknown;
        id?: unknown;
        current?: unknown;
      };
      if (result.revoked !== true || result.id !== id || typeof result.current !== "boolean")
        throw new Error();
      if (active.current !== owner) return;
      if (result.current) {
        window.location.assign("/sign-in");
        return;
      }
      setSnapshot((value) =>
        value?.accountId === owner
          ? { ...value, sessions: value.sessions.filter((row) => row.id !== id) }
          : value,
      );
      setNotice({ accountId: owner, text: "Device signed out." });
    } catch {
      if (active.current === owner)
        setNotice({ accountId: owner, text: "Device sign-out was not confirmed. Please retry." });
    } finally {
      setBusy((value) => (value?.accountId === owner && value.id === id ? null : value));
    }
  }
  const current = snapshot?.accountId === accountId ? snapshot : null;
  const message = notice?.accountId === accountId ? notice.text : "";
  return (
    <section className="accountSessions" aria-labelledby="account-sessions-heading">
      <h3 id="account-sessions-heading">Active devices</h3>
      <p>Review your sign-in sessions and sign out a device you no longer use.</p>
      {message && <p role="status">{message}</p>}
      {!current && !message && <p role="status">Loading active devices…</p>}
      {current?.sessions.length === 0 && <p>No active device sessions were returned.</p>}
      {current && (
        <ul>
          {current.sessions.map((session) => (
            <li key={session.id}>
              <div>
                <strong>
                  {session.device || "Device"}
                  {session.current ? " — this device" : ""}
                </strong>
                <span>
                  Last active:{" "}
                  {session.lastActiveAt
                    ? new Date(session.lastActiveAt).toLocaleString()
                    : "Not available"}
                </span>
              </div>
              <button
                type="button"
                className="settingsSecondary"
                disabled={busy?.accountId === accountId}
                onClick={() => void revoke(session.id)}
                aria-label={`Sign out ${session.device || "device"}${session.current ? " (this device)" : ""}`}
              >
                {busy?.accountId === accountId && busy.id === session.id
                  ? "Signing out…"
                  : "Sign out"}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className="settingsSecondary"
        disabled={busy?.accountId === accountId}
        onClick={() => setRefresh((value) => value + 1)}
      >
        Refresh devices
      </button>
    </section>
  );
}
