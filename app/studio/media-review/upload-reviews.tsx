"use client";
import { useCallback, useEffect, useState } from "react";
import { CONTENT_CHECK_LABELS, type ContentCheckOutcome } from "../../../lib/domain/content-check";
type Item = {
  id: string;
  title: string;
  channelName: string;
  note: string | null;
  version: number;
  status: keyof typeof CONTENT_CHECK_LABELS;
};
export function UploadReviews({
  endpoint = "/api/studio/media-upload-reviews",
  label = "Uploaded media",
}: {
  endpoint?: string;
  label?: string;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      if (!response.ok) throw new Error("Upload reviews unavailable.");
      const body = (await response.json()) as { items: Item[] };
      setItems(body.items);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Load failed.");
    }
  }, [endpoint]);
  useEffect(() => {
    // Initial state comes from the owner-scoped review request.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  async function review(item: Item, status: ContentCheckOutcome) {
    setBusy(item.id);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mediaId: item.id,
          status,
          note: notes[item.id] ?? "",
          version: item.version,
        }),
      });
      const body = (await response.json()) as { message?: string };
      if (!response.ok) throw new Error(body.message ?? "Review failed.");
      await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Review failed.");
    } finally {
      setBusy("");
    }
  }
  const pending = items.filter((item) => item.status !== "cleared" && item.status !== "removed");
  const reviewed = items.filter((item) => item.status === "cleared" || item.status === "removed");
  const renderCard = (item: Item) => (
    <article key={item.id}>
      <h3>{item.title}</h3>
      <p>
        {item.channelName} · {CONTENT_CHECK_LABELS[item.status]}
      </p>
      {item.note && <p>{item.note}</p>}
      <label>
        Reason for removal
        <textarea
          maxLength={2000}
          value={notes[item.id] ?? ""}
          onChange={(event) =>
            setNotes((current) => ({ ...current, [item.id]: event.target.value }))
          }
        />
      </label>
      <div className="reviewQueueActions">
        <button type="button" disabled={Boolean(busy)} onClick={() => void review(item, "cleared")}>
          Clear
        </button>
        <button
          type="button"
          disabled={Boolean(busy) || !notes[item.id]?.trim()}
          onClick={() => void review(item, "removed")}
        >
          Remove as illegal
        </button>
      </div>
    </article>
  );
  return (
    <section className="reviewQueue" aria-label={label}>
      <header>
        <h2>{label}</h2>
        <span>{pending.length ? `${pending.length} waiting` : "Nothing waiting"}</span>
      </header>
      {error && <p role="alert">{error}</p>}
      {pending.map(renderCard)}
      {reviewed.length > 0 && (
        <details>
          <summary>Reviewed history ({reviewed.length})</summary>
          {reviewed.map(renderCard)}
        </details>
      )}
    </section>
  );
}
