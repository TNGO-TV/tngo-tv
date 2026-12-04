"use client";
import { useEffect, useRef, useState } from "react";
import type { InvitationImportRow } from "../../../lib/domain/invitation-import";
export function BulkInvites() {
  const [csv, setCsv] = useState(""),
    [rows, setRows] = useState<InvitationImportRow[]>([]),
    [message, setMessage] = useState(""),
    [running, setRunning] = useState(false),
    [progress, setProgress] = useState<Record<string, number>>({});
  const active = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      void fetch("/api/studio/invitations", { cache: "no-store", signal: controller.signal })
        .then(async (response) => {
          if (response.ok)
            setProgress(
              ((await response.json()) as { delivery?: Record<string, number> }).delivery ?? {},
            );
        })
        .catch(() => undefined);
    load();
    const timer = setInterval(load, 5000);
    return () => {
      active.current = false;
      controller.abort();
      clearInterval(timer);
    };
  }, []);
  async function preview(commit = false) {
    setMessage("");
    try {
      const response = await fetch("/api/studio/invitations/import", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ csv, commit }),
        }),
        data = (await response.json()) as {
          rows: InvitationImportRow[];
          queued?: boolean;
          message?: string;
        };
      if (!response.ok) throw Error(data.message ?? "Import unavailable.");
      setRows(data.rows);
      if (data.queued) {
        setMessage("Invitations queued.");
        setRows([]);
        setCsv("");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Import unavailable.");
    }
  }
  async function send() {
    active.current = true;
    setRunning(true);
    setMessage("");
    try {
      while (active.current) {
        const response = await fetch("/api/studio/invitations/dispatch", { method: "POST" }),
          data = (await response.json()) as {
            blocked?: boolean;
            reason?: string;
            empty?: boolean;
            retryAfterMs?: number;
          };
        if (!response.ok || data.blocked) throw Error(data.reason ?? "Delivery unavailable.");
        const list = await fetch("/api/studio/invitations", { cache: "no-store" });
        if (list.ok)
          setProgress(
            ((await list.json()) as { delivery?: Record<string, number> }).delivery ?? {},
          );
        if (data.empty) break;
        await new Promise((resolve) => setTimeout(resolve, data.retryAfterMs ?? 1000));
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Delivery unavailable.");
    } finally {
      active.current = false;
      setRunning(false);
    }
  }
  return (
    <section aria-label="Bulk invitations">
      <h2>Import invitations</h2>
      <div className="invitationForm">
        <label>
          CSV file
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={running}
            onChange={(event) => {
              const file = event.target.files?.[0];
              setRows([]);
              if (file) {
                if (file.size > 512000) {
                  setMessage("Choose a CSV under 500 KB.");
                  return;
                }
                void file.text().then(setCsv);
              }
            }}
          />
        </label>
        <p>Columns: email, role, brand</p>
        <div className="invitationActions">
          <button disabled={!csv || running} onClick={() => void preview()}>
            Preview
          </button>
          {rows.length > 0 && (
            <button
              disabled={running || rows.some((row) => row.error !== null)}
              onClick={() => void preview(true)}
            >
              Queue {rows.length} invitations
            </button>
          )}
        </div>
      </div>
      {rows.length > 0 && (
        <div className="invitationList">
          {rows.map((row) => (
            <article key={row.line}>
              <span>{row.line}</span>
              <strong>{row.email}</strong>
              <span>{row.role}</span>
              <span>{row.brand}</span>
              <span role={row.error ? "alert" : undefined}>{row.error ?? "Ready"}</span>
            </article>
          ))}
        </div>
      )}
      <h2>Delivery</h2>
      <div className="invitationActions">
        <button disabled={running} onClick={() => void send()}>
          Send queued invitations
        </button>
        {running && (
          <button
            onClick={() => {
              active.current = false;
            }}
          >
            Pause
          </button>
        )}
      </div>
      <p role="status">
        {Object.entries(progress)
          .map(([key, value]) => `${key}: ${value}`)
          .join(" · ")}
      </p>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
