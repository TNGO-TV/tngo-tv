"use client";
import { useCallback, useEffect, useState } from "react";
import "./studio-tools.css";
type Item = { mediaId: string; title: string; status: string; vtt: string; version: number };
export function StudioCaptions({
  slug,
  canEdit,
  creator = false,
}: {
  slug: string;
  canEdit: boolean;
  creator?: boolean;
}) {
  const [cursor, setCursor] = useState("");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [items, setItems] = useState<Item[]>([]),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const endpoint = `/api/brand-studio/channels/${encodeURIComponent(slug)}/captions`;
  const load = useCallback(async () => {
    try {
      const response = await fetch(
        endpoint + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""),
        { cache: "no-store" },
      );
      if (!response.ok) return;
      const body = (await response.json()) as { items: Item[]; nextCursor?: string | null };
      setItems(body.items);
      setNextCursor(body.nextCursor ?? null);
    } catch {
      setMessage("Captions unavailable.");
    }
  }, [endpoint, cursor]);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);
  useEffect(() => {
    if (!items.some((item) => ["reserved", "processing", "uncertain"].includes(item.status)))
      return;
    const timer = setTimeout(() => void load(), 10000);
    return () => clearTimeout(timer);
  }, [items, load]);
  async function save(item: Item, action: string, file?: File) {
    setBusy(true);
    setMessage("");
    try {
      if (file && (!/\.vtt$/i.test(file.name) || file.size > 49152))
        throw Error("Choose a .vtt file under 48 KiB.");
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mediaId: item.mediaId,
          version: item.version,
          action,
          ...(file ? { vtt: await file.text() } : {}),
        }),
      });
      const body = (await response.json()) as { message?: string };
      if (!response.ok) throw Error(body.message ?? "Captions unavailable.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Captions unavailable.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Captions">
      <h2>Captions</h2>
      {message && <p role="status">{message}</p>}
      {items.map((item) => (
        <article key={item.mediaId}>
          <h3>{item.title}</h3>
          <p>
            {item.status === "ready"
              ? "Ready"
              : item.status === "missing"
                ? "No captions"
                : item.status === "uncertain"
                  ? "Request needs inspection"
                  : "Processing"}
          </p>
          {canEdit && (
            <>
              <label htmlFor={`vtt-${item.mediaId}`}>Upload .vtt</label>
              <input
                id={`vtt-${item.mediaId}`}
                type="file"
                accept=".vtt,text/vtt"
                disabled={busy}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (file) void save(item, "upload", file);
                }}
              />
              <button
                type="button"
                disabled={busy || ["reserved", "processing", "uncertain"].includes(item.status)}
                onClick={() => void save(item, "generate")}
              >
                Generate captions
              </button>
            </>
          )}
          {creator && item.vtt && (
            <>
              <p>Load these captions into the submission, then save and submit for review.</p>
              <button
                type="button"
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent("studio:captions", {
                      detail: { mediaId: item.mediaId, vtt: item.vtt },
                    }),
                  )
                }
              >
                Use in submission
              </button>
            </>
          )}
        </article>
      ))}
      {cursor && (
        <button type="button" disabled={busy} onClick={() => setCursor("")}>
          First captions
        </button>
      )}
      {nextCursor && (
        <button type="button" disabled={busy} onClick={() => setCursor(nextCursor)}>
          Next captions
        </button>
      )}
    </section>
  );
}
