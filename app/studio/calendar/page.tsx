"use client";
import { useEffect, useState } from "react";
import type { CalendarEvent } from "../../../lib/domain/calendar";
const blank = {
  id: "",
  date: "",
  name: "",
  discipline: "",
  location: "",
  image: "",
  imageWidth: 1920,
  imageHeight: 1080,
  link: "",
  published: false,
  expectedVersion: 0,
};
export default function CalendarStudio() {
  const [events, setEvents] = useState<CalendarEvent[]>([]),
    [draft, setDraft] = useState(blank),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    fetch("/api/studio/calendar", { signal: c.signal })
      .then(async (r) => {
        if (!r.ok) throw Error("Calendar unavailable.");
        setEvents(await r.json());
      })
      .catch((e) => {
        if (!c.signal.aborted) setMessage(e.message);
      });
    return () => c.abort();
  }, []);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const response = await fetch("/api/studio/calendar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = (await response.json()) as CalendarEvent[] & {
        message?: string;
      };
      if (!response.ok) throw Error(data.message || "Could not save.");
      setEvents(data);
      const saved = (data as CalendarEvent[]).find((x) => x.id === draft.id);
      if (saved)
        setDraft({
          ...saved,
          published: saved.published === 1,
          imageWidth: saved.imageWidth || 1920,
          imageHeight: saved.imageHeight || 1080,
          expectedVersion: saved.version,
        });
      setMessage("Saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="edCalendarStudio">
      <h1>Sporting calendar</h1>
      <button onClick={() => setDraft(blank)}>Add event</button>
      {message && <p role="status">{message}</p>}
      <form onSubmit={save}>
        {(
          [
            "id",
            "date",
            "name",
            "discipline",
            "location",
            "image",
            "link",
          ] as const
        ).map((key) => (
          <label key={key}>
            {key}
            <input
              required={["id", "date", "name"].includes(key)}
              type={key === "date" ? "date" : "text"}
              value={draft[key]}
              disabled={key === "id" && draft.expectedVersion > 0}
              onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
            />
          </label>
        ))}
        {(["imageWidth", "imageHeight"] as const).map((key) => (
          <label key={key}>
            {key}
            <input
              type="number"
              min="1"
              value={draft[key]}
              onChange={(e) =>
                setDraft({ ...draft, [key]: Number(e.target.value) })
              }
            />
          </label>
        ))}
        <label>
          <input
            type="checkbox"
            checked={draft.published}
            onChange={(e) =>
              setDraft({ ...draft, published: e.target.checked })
            }
          />
          Published
        </label>
        <button className="primary" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
      </form>
      <ul>
        {events.map((e) => (
          <li key={e.id}>
            <button
              onClick={() =>
                setDraft({
                  ...e,
                  imageWidth: e.imageWidth || 1920,
                  imageHeight: e.imageHeight || 1080,
                  published: e.published === 1,
                  expectedVersion: e.version,
                })
              }
            >
              {e.date} · {e.name} · {e.published ? "Published" : "Draft"}
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
