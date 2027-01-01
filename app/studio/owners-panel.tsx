"use client";

import { useEffect, useRef, useState } from "react";
import "./owners-panel.css";

type Owner = { accountUserId: string | null; status: string; configured: boolean };
const endpoint = "/api/studio/owners";

const errors: Record<string, string> = {
  INVALID_ACCOUNT: "Enter the verified account ID.",
  ACCOUNT_UNAVAILABLE: "An active verified account is required.",
  LAST_OWNER: "The last active owner must keep access.",
  OWNER_SELF_REVOKE: "You cannot revoke your own membership.",
  OWNER_CHANGE_REFUSED: "The membership has changed. Refresh the owners list.",
};

export function OwnersPanel() {
  const [owners, setOwners] = useState<Owner[] | null>(null);
  const [revision, setRevision] = useState(0);
  const [email, setEmail] = useState("");
  const [confirmEmail, setConfirmEmail] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const result = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
        if (!result.ok) throw new Error();
        const payload = await result.json();
        const rows =
          payload && typeof payload === "object" && "owners" in payload ? payload.owners : null;
        if (
          !Array.isArray(rows) ||
          !rows.every(
            (row) =>
              (row?.accountUserId === null || typeof row?.accountUserId === "string") &&
              typeof row.status === "string" &&
              typeof row.configured === "boolean",
          )
        )
          throw new Error();
        if (!controller.signal.aborted) setOwners(rows);
      } catch {
        if (!controller.signal.aborted) setError("The owners list could not be loaded.");
      }
    }
    void load();
    return () => controller.abort();
  }, [revision]);

  function refresh() {
    setOwners(null);
    setConfirmEmail("");
    setError("");
    setRevision((value) => value + 1);
  }

  async function change(method: "POST" | "DELETE", address: string) {
    if (writing.current || !owners) return;
    writing.current = true;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(endpoint, {
        method,
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountUserId: address }),
      });
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          setOwners(null);
          setConfirmEmail("");
          setEmail("");
          setError("Owner access is required.");
          return;
        }
        const payload = await response.json();
        const code =
          payload && typeof payload === "object" && "error" in payload ? payload.error : null;
        setError(
          typeof code === "string" && Object.hasOwn(errors, code)
            ? errors[code]
            : "The owner membership could not be changed.",
        );
        return;
      }
      if (method === "POST") setEmail("");
      setNotice(method === "POST" ? "Owner membership granted." : "Owner membership revoked.");
      refresh();
    } catch {
      setError("The change could not be confirmed. Refresh the owners list.");
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  const activeCount = owners?.filter((owner) => owner.status === "active").length ?? 0;
  return (
    <section
      id="settings"
      className="studioPanel studioOwners"
      aria-labelledby="studio-settings-title"
    >
      <div className="studioPanelHead">
        <div>
          <p className="studioKicker">ACCESS</p>
          <h2 id="studio-settings-title">Studio settings</h2>
        </div>
      </div>
      <h3>Owners</h3>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {owners === null ? (
        error ? (
          <button type="button" onClick={refresh}>
            Retry owners list
          </button>
        ) : (
          <p role="status">Loading owners…</p>
        )
      ) : (
        <>
          <p>Owner access requires an active membership and a configured sign-in account.</p>
          {owners.length ? (
            <ul>
              {owners.map((owner) => (
                <li key={owner.accountUserId ?? "unbound"}>
                  <div>
                    <strong>{owner.accountUserId ?? "Unbound legacy membership"}</strong>
                    <span>
                      {owner.status} ·{" "}
                      {owner.configured
                        ? "Trigger account configured"
                        : "Sign-in account not configured"}
                    </span>
                  </div>
                  {owner.status === "active" &&
                    (confirmEmail === owner.accountUserId ? (
                      <div className="ownerActions">
                        <button
                          type="button"
                          disabled={saving}
                          aria-label={`Confirm revocation for ${owner.accountUserId ?? "Unbound legacy membership"}`}
                          onClick={() => void change("DELETE", owner.accountUserId ?? "")}
                        >
                          Confirm revoke
                        </button>
                        <button type="button" disabled={saving} onClick={() => setConfirmEmail("")}>
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={saving || activeCount <= 1 || !owner.accountUserId}
                        aria-label={`Revoke membership for ${owner.accountUserId ?? "Unbound legacy membership"}`}
                        onClick={() => setConfirmEmail(owner.accountUserId ?? "")}
                      >
                        Revoke
                      </button>
                    ))}
                </li>
              ))}
            </ul>
          ) : (
            <p>No owner memberships.</p>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void change("POST", email.trim());
            }}
          >
            <label htmlFor="owner-email">Verified account ID</label>
            <input
              type="text"
              id="owner-email"
              autoComplete="off"
              required
              maxLength={254}
              value={email}
              disabled={saving}
              onChange={(event) => setEmail(event.target.value)}
            />
            <button type="submit" disabled={saving || !email.trim()}>
              Grant owner membership
            </button>
          </form>
          <button type="button" disabled={saving} onClick={refresh}>
            Refresh owners list
          </button>
        </>
      )}
    </section>
  );
}
