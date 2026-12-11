"use client";
import { useEffect, useState } from "react";
import "../directory.css";
import "./calendar.css";
import type { CalendarEvent } from "../../../lib/domain/calendar";
const blank = {
  id: "",
  date: "",
  name: "",
  discipline: "",
  location: "",
  venueName: "",
  organizerName: "",
  organizerUrl: "",
  registrationUrl: "",
  image: "",
  imageWidth: 0,
  imageHeight: 0,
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
    if (busy) return;
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    const published =
      submitter instanceof HTMLButtonElement && submitter.name === "published"
        ? submitter.value === "true"
        : draft.published;
    setBusy(true);
    try {
      const response = await fetch("/api/studio/calendar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...draft, published }),
      });
      const data = (await response.json()) as CalendarEvent[] & {
        message?: string;
      };
      if (!response.ok) throw Error(data.message || "Could not save.");
      setEvents(data);
      const saved = (data as CalendarEvent[]).find((x) => x.id === draft.id);
      if (saved)
        setDraft({
          ...blank,
          ...saved,
          published: saved.published === 1,
          imageWidth: saved.imageWidth || 0,
          imageHeight: saved.imageHeight || 0,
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
    <main className="studioDirectory calendarStudio">
      <p>TNGO Studio</p>
      <h1>Sporting calendar</h1>
      <section>
        <h2>Events</h2>
        <div>
          {events.length ? (
            events.map((event) => (
              <button
                type="button"
                disabled={busy}
                key={event.id}
                className="calendarRecord"
                aria-pressed={event.id === draft.id}
                onClick={() =>
                  setDraft({
                    ...blank,
                    ...event,
                    imageWidth: event.imageWidth || 0,
                    imageHeight: event.imageHeight || 0,
                    published: event.published === 1,
                    expectedVersion: event.version,
                  })
                }
              >
                {event.name} · {event.date} · {event.published ? "Published" : "Draft"} ·{" "}
                {event.location}
              </button>
            ))
          ) : (
            <p className="calendarLine">No events yet. Add the first one below.</p>
          )}
        </div>
      </section>
      <section>
        <h2>{draft.expectedVersion ? "Event details" : "New event"}</h2>
        <form onSubmit={save}>
          <fieldset disabled={busy}>
            {(
              [
                ["name", "Title"],
                ["date", "Date"],
                ["location", "Location"],
              ] as const
            ).map(([key, label]) => (
              <label className="calendarField" key={key}>
                <span>{label}</span>
                <input
                  type={key === "date" ? "date" : "text"}
                  required={key !== "location"}
                  value={draft[key]}
                  onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                />
              </label>
            ))}
            <div className="calendarExtra">
              <button
                type="button"
                onClick={() => {
                  setDraft(blank);
                  setMessage("");
                }}
              >
                Add event
              </button>
              <label>
                id
                <input
                  required
                  disabled={draft.expectedVersion > 0}
                  value={draft.id}
                  onChange={(e) => setDraft({ ...draft, id: e.target.value })}
                />
              </label>
              <details className="calendarOptions">
                <summary>Event settings</summary>
                <div className="calendarOptionFields">
                  {(
                    [
                      ["discipline", "Discipline"],
                      ["image", "Image"],
                      ["link", "Official match information URL"],
                      ["venueName", "Venue name"],
                      ["organizerName", "Organizer or tour name"],
                      ["organizerUrl", "Official organizer or tour URL"],
                      ["registrationUrl", "Registration URL"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key}>
                      {label}
                      <input
                        value={draft[key]}
                        onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                      />
                    </label>
                  ))}
                  {(["imageWidth", "imageHeight"] as const).map((key) => (
                    <label key={key}>
                      {key}
                      <input
                        type="number"
                        required={Boolean(draft.image)}
                        disabled={!draft.image}
                        min="1"
                        value={draft[key]}
                        onChange={(e) => setDraft({ ...draft, [key]: Number(e.target.value) })}
                      />
                    </label>
                  ))}
                </div>
              </details>
            </div>
            <div className="calendarActions">
              <button type="submit" name="published" value="false">
                Save draft
              </button>
              <button type="submit" name="published" value="true">
                Publish
              </button>
            </div>
          </fieldset>
        </form>
        {message && <p role="status">{message}</p>}
      </section>
    </main>
  );
}
