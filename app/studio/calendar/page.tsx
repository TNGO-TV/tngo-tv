"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useViewport } from "../../device-hint";
import { frameTree, linkLine } from "../../figma-layouts/bind";
import { footerRoutes } from "../../figma-layouts/footer";
import type { RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/studio--calendar.json";
import "../directory.css";
import "./calendar.css";
import type { CalendarEvent } from "../../../lib/domain/calendar";
import { displayText } from "../../../lib/domain/wireframe-text";
const blank = {
  id: "",
  date: "",
  name: "",
  discipline: "",
  location: "",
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
  const { device } = useViewport();
  const tree = frameTree((layouts as unknown as RouteLayouts)[device]);
  const content = tree.section("Content")!;
  const [eyebrow, heading, list, details, footer] = tree.children(content);
  const [listHeading, table] = tree.children(list);
  const [columns, ...rows] = tree.children(table);
  const [formHeading, ...fields] = tree.children(details);
  const actions = tree.find(details, "Actions")[0];
  const footerLine = tree.textIn(footer)!;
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
    <main className="studioDirectory calendarStudio" data-figma-node={content.id}>
      <p data-figma-node={eyebrow.id}>{displayText(eyebrow.text)}</p>
      <h1 data-figma-node={heading.id}>{displayText(heading.text)}</h1>
      <section data-figma-node={list.id}>
        <h2 data-figma-node={listHeading.id}>{displayText(listHeading.text)}</h2>
        <div data-figma-node={table.id}>
          <p className="calendarLine" data-figma-node={columns.id}>
            {displayText(columns.text)}
          </p>
          {events.length
            ? events.map((event) => (
                <button
                  type="button"
                  disabled={busy}
                  key={event.id}
                  className="calendarRecord"
                  aria-pressed={event.id === draft.id}
                  onClick={() =>
                    setDraft({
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
            : rows.map((row) => {
                const line = tree.textIn(row)!;
                return (
                  <div className="calendarRecord" key={row.id} data-figma-node={row.id}>
                    <p
                      className="calendarLine"
                      data-figma-node={line.id}
                      style={{ minHeight: line.box?.[3] }}
                    >
                      {displayText(line.text)}
                    </p>
                  </div>
                );
              })}
        </div>
      </section>
      <section data-figma-node={details.id}>
        <h2 data-figma-node={formHeading.id}>{displayText(formHeading.text)}</h2>
        <form onSubmit={save}>
          <fieldset disabled={busy}>
            {(["name", "date", "location", "description"] as const).map((key, index) => {
              const label = fields[index * 2],
                input = fields[index * 2 + 1];
              return (
                <label className="calendarField" key={key}>
                  <span data-figma-node={label.id}>{displayText(label.text)}</span>
                  <input
                    data-figma-node={input.id}
                    type={key === "date" ? "date" : "text"}
                    disabled={key === "description"}
                    required={key === "name" || key === "date"}
                    value={key === "description" ? "" : draft[key]}
                    onChange={(e) => {
                      if (key !== "description") setDraft({ ...draft, [key]: e.target.value });
                    }}
                  />
                </label>
              );
            })}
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
                  {(["discipline", "image", "link"] as const).map((key) => (
                    <label key={key}>
                      {key}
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
              <label>
                <input
                  type="checkbox"
                  checked={draft.published}
                  onChange={(e) => setDraft({ ...draft, published: e.target.checked })}
                />{" "}
                Published
              </label>
              <button type="submit">{busy ? "Saving…" : "Save"}</button>
            </div>
            <div className="calendarActions" data-figma-node={actions.id}>
              {tree.children(actions).map((button) => {
                const label = tree.textIn(button)!;
                return (
                  <button
                    type="submit"
                    name="published"
                    value={String(label.text === "Publish")}
                    key={button.id}
                    data-figma-node={button.id}
                  >
                    <span data-figma-node={label.id}>{displayText(label.text)}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        </form>
        {message && <p role="status">{message}</p>}
      </section>
      <footer data-figma-node={footer.id}>
        <p data-figma-node={footerLine.id}>
          {linkLine(footerLine.text ?? "", footerRoutes).map((part, i) =>
            part.href ? (
              <Link key={i} href={part.href}>
                {part.text}
              </Link>
            ) : (
              part.text
            ),
          )}
        </p>
      </footer>
    </main>
  );
}
