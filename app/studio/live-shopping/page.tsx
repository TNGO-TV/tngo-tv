"use client";

import React, { useCallback, useEffect, useState } from "react";
import { showTime } from "../../../lib/domain/live-shopping";
import { shopMoney } from "../../../lib/domain/shop-money";
import "../directory.css";
import "./live-desk.css";

type Message = { id: string; text: string; host: number; name: string; reports: number };
type Show = {
  id: string;
  title: string;
  host: string;
  brand: string;
  startsAt: string;
  image: string;
  status: "draft" | "published";
  version: number;
  eventId: string | null;
  eventStatus: string | null;
  eventVersion: number | null;
  streamActive: number;
  currentProductId: string | null;
  recordingPublished: number;
  productIds: string[];
  messages: Message[];
};
type StoreProduct = {
  id: string;
  title: string;
  brand: string | null;
  priceMinor: number;
  currency: string;
  stock: number;
};
type Desk = { shows: Show[]; catalogue: StoreProduct[]; brands: string[] };
type Draft = {
  id?: string;
  version?: number;
  title: string;
  host: string;
  brand: string;
  startsAt: string;
  productIds: string[];
};
const blank: Draft = { title: "", host: "", brand: "", startsAt: "", productIds: [] };

/** An ISO time as the value of a date-and-time field in this computer's time zone. */
function fieldTime(iso: string) {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const body = (await response.json().catch(() => ({}))) as T & { message?: string };
  if (!response.ok) throw new Error(body.message || "That didn't work. Try again.");
  return body;
}
const post = <T,>(url: string, body: object) =>
  call<T>(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

/** The desk that plans and runs the shows on Live Shopping. */
export default function LiveDeskPage() {
  const [desk, setDesk] = useState<Desk | null>(null);
  const [draft, setDraft] = useState<Draft>(blank);
  const [photo, setPhoto] = useState<File | null>(null);
  // A new picture field after each save, because a file field can't be emptied.
  const [saves, setSaves] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [feed, setFeed] = useState<{ showId: string; url: string; streamKey: string } | null>(null);
  const running = desk?.shows.some((show) => show.eventStatus === "forwarding");

  const load = useCallback(async () => setDesk(await call<Desk>("/api/studio/live-shows")), []);

  useEffect(() => {
    const ask = () =>
      void load().catch((error: Error) => {
        setNotice(error.message);
      });
    ask();
    if (!running) return;
    const timer = window.setInterval(ask, 5_000);
    return () => window.clearInterval(timer);
  }, [load, running]);

  // The camera's key leaves the screen as soon as the page does.
  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === "hidden") setFeed(null);
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);

  async function run(work: () => Promise<unknown>, done: string) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      await work();
      setNotice(done);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "That didn't work. Try again.");
    } finally {
      await load().catch(() => undefined);
      setBusy(false);
    }
  }

  const change = (show: Show, body: object) =>
    post(`/api/studio/live-shows/${encodeURIComponent(show.id)}`, body);

  /** Moves the camera feed one step on and returns its new version. */
  async function camera(eventId: string, action: string, version: number) {
    const { event } = await post<{ event: { version: number } }>(
      `/api/studio/broadcasts/${encodeURIComponent(eventId)}`,
      { action, version, idempotencyKey: crypto.randomUUID() },
    );
    return event.version;
  }

  async function setUpCamera(show: Show) {
    let { eventId, eventVersion } = show;
    if (!eventId) {
      const { event } = await post<{ event: { id: string; version: number } }>(
        "/api/studio/broadcasts",
        {
          action: "create_event",
          title: show.title,
          sourceType: "live_encoder",
          contentPolicy: "firearm_handling",
          destinationIds: [],
          policyAcknowledged: true,
          idempotencyKey: crypto.randomUUID(),
        },
      );
      await change(show, { action: "attach_camera", eventId: event.id });
      eventId = event.id;
      eventVersion = event.version;
    }
    await camera(eventId, "prepare", eventVersion!);
  }

  async function goLive(show: Show) {
    let version = show.eventVersion!;
    if (show.eventStatus === "prepared") version = await camera(show.eventId!, "arm", version);
    await camera(show.eventId!, "start", version);
  }

  async function reveal(show: Show) {
    const { ingest } = await post<{ ingest: { url: string; streamKey: string } }>(
      `/api/studio/broadcasts/${encodeURIComponent(show.eventId!)}/ingest`,
      { confirm: true, version: show.eventVersion },
    );
    setFeed({ showId: show.id, ...ingest });
  }

  async function save() {
    const { id } = await post<{ id: string }>("/api/studio/live-shows", {
      ...draft,
      startsAt: draft.startsAt ? new Date(draft.startsAt).toISOString() : "",
    });
    if (photo)
      await call(`/api/studio/live-shows/${encodeURIComponent(id)}/image`, {
        method: "PUT",
        headers: { "content-type": photo.type },
        body: photo,
      });
    setDraft(blank);
    setPhoto(null);
    setSaves((count) => count + 1);
  }

  const product = (id: string) => desk?.catalogue.find((item) => item.id === id);
  const field = (key: "title" | "host" | "brand", label: string, maxLength: number) => (
    <label>
      {label}
      <input
        required
        maxLength={maxLength}
        list={key === "brand" ? "desk-brands" : undefined}
        value={draft[key]}
        onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
      />
    </label>
  );

  return (
    <main className="studioDirectory liveDesk">
      <p>TNGO Studio</p>
      <h1>Live Shopping</h1>
      <div role="status" className="liveDeskNotice">
        {notice}
      </div>
      <section aria-labelledby="desk-shows">
        <h2 id="desk-shows">Shows</h2>
        {desk && desk.shows.length === 0 ? <p>Add your first show below.</p> : null}
        <ul className="liveDeskShows">
          {desk?.shows.map((show) => (
            <li key={show.id}>
              <div className="liveDeskHead">
                <div>
                  <h3>{show.title}</h3>
                  <p>
                    {showTime(show.startsAt)}. {show.brand}, with {show.host}.
                  </p>
                  <p>{stateOf(show)}</p>
                </div>
                <div className="liveDeskActions">{actions(show)}</div>
              </div>
              {feed?.showId === show.id ? (
                <div className="liveDeskFeed">
                  <label>
                    Server
                    <input readOnly value={feed.url} />
                  </label>
                  <label>
                    Stream key
                    <input readOnly value={feed.streamKey} />
                  </label>
                  <button type="button" onClick={() => setFeed(null)}>
                    Hide
                  </button>
                </div>
              ) : null}
              {show.eventStatus === "forwarding" ? controls(show) : null}
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="desk-details">
        <h2 id="desk-details">{draft.id ? "Change the show" : "New show"}</h2>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(save, "The show is saved.");
          }}
        >
          <div className="liveDeskFields">
            {field("title", "Title", 80)}
            {field("host", "Host", 60)}
            {field("brand", "Brand", 60)}
            <datalist id="desk-brands">
              {desk?.brands.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
            <label>
              Date and time on this computer
              <input
                type="datetime-local"
                required
                value={draft.startsAt}
                onChange={(event) => setDraft({ ...draft, startsAt: event.target.value })}
              />
            </label>
            <label>
              Picture, 1920×1080 or larger
              <input
                key={`${draft.id ?? "new"} ${saves}`}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
              />
            </label>
          </div>
          <fieldset>
            <legend>Products from the TNGO Store, in the order you tick them</legend>
            {desk?.catalogue.length === 0 ? (
              <p>Publish the products in the store first. Their price and stock come from there.</p>
            ) : null}
            {desk?.catalogue.map((item) => (
              <label key={item.id}>
                <input
                  type="checkbox"
                  checked={draft.productIds.includes(item.id)}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      productIds: event.target.checked
                        ? [...draft.productIds, item.id]
                        : draft.productIds.filter((id) => id !== item.id),
                    })
                  }
                />
                {item.title}, {shopMoney(item.priceMinor, item.currency)}, {item.stock} in stock
              </label>
            ))}
          </fieldset>
          <div className="liveDeskActions">
            <button type="submit" disabled={busy}>
              Save show
            </button>
            {draft.id ? (
              <button type="button" onClick={() => setDraft(blank)}>
                Cancel
              </button>
            ) : null}
          </div>
        </form>
      </section>
    </main>
  );

  function actions(show: Show) {
    const button = (label: string, work: () => Promise<unknown>, done: string) => (
      <button key={label} type="button" disabled={busy} onClick={() => void run(work, done)}>
        {label}
      </button>
    );
    const status = show.eventStatus;
    const list = [];
    if (status !== "stopped")
      list.push(
        <button
          key="edit"
          type="button"
          disabled={busy}
          onClick={() => {
            setPhoto(null);
            setDraft({
              id: show.id,
              version: show.version,
              title: show.title,
              host: show.host,
              brand: show.brand,
              startsAt: fieldTime(show.startsAt),
              productIds: show.productIds,
            });
            document.getElementById("desk-details")?.scrollIntoView({ behavior: "smooth" });
          }}
        >
          Change
        </button>,
      );
    if (show.status === "draft")
      list.push(
        button("Publish", () => change(show, { action: "publish" }), "The show is published."),
      );
    else if (status !== "forwarding")
      list.push(
        button(
          "Take off the page",
          () => change(show, { action: "withdraw" }),
          "The show is off the page.",
        ),
      );
    if (!status || status === "draft")
      list.push(button("Set up the camera", () => setUpCamera(show), "The camera feed is ready."));
    if (status && ["prepared", "armed", "forwarding"].includes(status))
      list.push(
        button(
          "Camera settings",
          () => reveal(show),
          "Put the server and key into your camera software.",
        ),
      );
    if (show.status === "published" && (status === "prepared" || status === "armed"))
      list.push(
        button("Go live", () => goLive(show), "Started. The page shows it once the camera sends."),
      );
    if (status === "forwarding")
      list.push(
        button(
          "End show",
          () => camera(show.eventId!, "stop", show.eventVersion!),
          "The show has ended.",
        ),
      );
    if (status === "error" || status === "stop_pending")
      list.push(
        button(
          "Close the camera feed",
          () => camera(show.eventId!, "reconcile", show.eventVersion!),
          "The camera feed is closed.",
        ),
      );
    if (status === "stopped")
      list.push(
        show.recordingPublished
          ? button(
              "Hide the recording",
              () => change(show, { action: "withdraw_recording" }),
              "The recording is hidden.",
            )
          : button(
              "Publish the recording",
              () => change(show, { action: "publish_recording" }),
              "The recording is on Live Shopping.",
            ),
      );
    return list;
  }

  /** What the host's helper needs while the show runs: the product on screen and the chat. */
  function controls(show: Show) {
    const reported = show.messages.filter((message) => message.reports > 0);
    const lines = [...reported, ...show.messages.filter((message) => message.reports === 0)];
    return (
      <div className="liveDeskRunning">
        <div>
          <h4>On screen now</h4>
          {show.productIds.length === 0 ? <p>This show has no products.</p> : null}
          {show.productIds.map((id, position) => {
            const current = show.currentProductId ? show.currentProductId === id : position === 0;
            return (
              <button
                key={id}
                type="button"
                disabled={busy}
                aria-pressed={current}
                onClick={() =>
                  void run(
                    () => change(show, { action: "show_product", productId: id }),
                    `${product(id)?.title ?? "The product"} is on screen.`,
                  )
                }
              >
                {product(id)?.title ?? "Not in the store now"}
              </button>
            );
          })}
        </div>
        <div>
          <h4>Chat</h4>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const text = String(new FormData(form).get("text") ?? "").trim();
              if (!text) return;
              form.reset();
              void run(() => change(show, { action: "reply", text }), "Your reply is in the chat.");
            }}
          >
            <input name="text" maxLength={280} autoComplete="off" aria-label="Reply as the host" />
            <button type="submit" disabled={busy}>
              Reply as {show.host}
            </button>
          </form>
          <ul>
            {lines.map((message) => (
              <li key={message.id}>
                <span>
                  <strong>{message.name}</strong> {message.text}
                  {message.reports > 0 ? <em> Reported by {message.reports}.</em> : null}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Remove ${message.name}'s message`}
                  onClick={() =>
                    void run(
                      () => change(show, { action: "remove_message", messageId: message.id }),
                      "The message is removed.",
                    )
                  }
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }
}

function stateOf(show: Show) {
  if (show.eventStatus === "forwarding")
    return show.streamActive ? "On air." : "Started. Waiting for the camera's picture.";
  if (show.eventStatus === "stopped")
    return show.recordingPublished ? "Ended. The recording is on the page." : "Ended.";
  if (show.eventStatus === "error" || show.eventStatus === "stop_pending")
    return "The camera feed needs closing before you can carry on.";
  const page = show.status === "published" ? "On the schedule." : "Not published.";
  return show.eventStatus && show.eventStatus !== "draft" ? `${page} The camera is set up.` : page;
}
