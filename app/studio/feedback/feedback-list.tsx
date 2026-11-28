"use client";
import { useEffect, useState } from "react";
type Item = {
  id: string;
  userId: string;
  role: string;
  url: string;
  width: number;
  message: string;
  status: string;
  hasScreenshot: boolean;
};
export function FeedbackList() {
  const [role, setRole] = useState(""),
    [status, setStatus] = useState(""),
    [items, setItems] = useState<Item[]>([]),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/studio/feedback?${new URLSearchParams({ role, status })}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw Error("Feedback unavailable.");
        setItems(((await response.json()) as { items: Item[] }).items);
        setError("");
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(reason.message);
      });
    return () => controller.abort();
  }, [role, status, refresh]);
  async function change(id: string, value: string) {
    try {
      const response = await fetch("/api/studio/feedback", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, status: value }),
      });
      if (!response.ok) throw Error("Update unavailable.");
      setRefresh((value) => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Update unavailable.");
    }
  }
  return (
    <>
      <div className="invitationForm">
        <label>
          Role
          <select value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="">All</option>
            {["viewer", "brand", "creator", "instructor", "owner", "staff"].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All</option>
            {["new", "seen", "fixed"].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="invitationList">
        {items.map((item) => (
          <article key={item.id}>
            <div>
              <strong>{item.role}</strong>
              <small>
                {item.url} · {item.width}px
              </small>
              <p>{item.message}</p>
              {item.hasScreenshot && (
                <a
                  href={`/api/studio/feedback/${encodeURIComponent(item.id)}/screenshot`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Screenshot
                </a>
              )}
            </div>
            <label>
              Status
              <select
                aria-label={`Status for feedback ${item.id}`}
                value={item.status}
                onChange={(event) => void change(item.id, event.target.value)}
              >
                {["new", "seen", "fixed"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
          </article>
        ))}
      </div>
    </>
  );
}
