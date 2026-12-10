"use client";
import { useEffect, useState } from "react";
import { contentCheckLabel } from "../../../lib/domain/content-check";
type Item = {
  id: string;
  version: number;
  status: string;
  note: string;
  slug: string;
  channelName: string;
  title: string;
};
export function CreatorUploadReviews() {
  const [items, setItems] = useState<Item[]>([]),
    [notes, setNotes] = useState<Record<string, string>>({}),
    [error, setError] = useState(""),
    [busy, setBusy] = useState("");
  useEffect(() => {
    let active = true;
    void fetch("/api/studio/creator-upload-reviews", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw Error("Reviews unavailable.");
        const body = (await response.json()) as { items: Item[] };
        if (active) setItems(body.items);
      })
      .catch((error) => {
        if (active) setError(error.message);
      });
    return () => {
      active = false;
    };
  }, []);
  async function review(item: Item, action: "clear" | "remove") {
    setBusy(item.id);
    setError("");
    try {
      const response = await fetch(
        `/api/brand-studio/channels/${encodeURIComponent(item.slug)}/submissions/${encodeURIComponent(item.id)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action, version: item.version, reviewNote: notes[item.id] ?? "" }),
        },
      );
      const body = (await response.json()) as { message?: string; item?: Item };
      if (!response.ok) throw Error(body.message ?? "Review failed.");
      setItems((current) => current.filter((value) => value.id !== item.id));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Review failed.");
    } finally {
      setBusy("");
    }
  }
  return (
    <section className="reviewQueue" aria-label="Creator uploads">
      <header>
        <h2>Creator uploads</h2>
        <span>{items.length ? `${items.length} waiting` : "Nothing waiting"}</span>
      </header>
      {error && <p role="alert">{error}</p>}
      {items.map((item) => (
        <article key={item.id}>
          <h3>{item.title}</h3>
          <p>
            {item.channelName} ·{" "}
            {item.status === "submitted" ? "Awaiting check" : contentCheckLabel(item.status)}
          </p>
          {item.note && <p>{item.note}</p>}
          <a href={`/channel-studio?channel=${encodeURIComponent(item.slug)}#submissions`}>
            Open upload
          </a>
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
            <button
              type="button"
              disabled={Boolean(busy) || item.status !== "submitted"}
              onClick={() => void review(item, "clear")}
            >
              Clear
            </button>
            <button
              type="button"
              disabled={Boolean(busy) || item.status !== "submitted" || !notes[item.id]?.trim()}
              onClick={() => void review(item, "remove")}
            >
              Remove as illegal
            </button>
          </div>
        </article>
      ))}
    </section>
  );
}
