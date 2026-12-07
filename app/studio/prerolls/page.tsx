"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import "../partners/partners.css";

type Spot = {
  id: string;
  kind: "sponsor" | "house";
  internalName: string;
  advertiserName: string;
  mediaId: string;
  ctaLabel: string | null;
  destinationUrl: string | null;
  status: "draft" | "active" | "paused" | "archived";
  startsAt: string | null;
  endsAt: string | null;
  weight: number;
  dailyCap: number | null;
  version: number;
  served: number;
  impressions: number;
  completes: number;
  skips: number;
  clicks: number;
};
type Form = Omit<Spot, "served" | "impressions" | "completes" | "skips" | "clicks" | "id"> & {
  startsAt: string;
  endsAt: string;
  ctaLabel: string;
  destinationUrl: string;
  dailyCap: number | null;
};
const empty = (): Form => ({
  kind: "sponsor",
  internalName: "",
  advertiserName: "",
  mediaId: "",
  ctaLabel: "",
  destinationUrl: "",
  status: "draft",
  startsAt: "",
  endsAt: "",
  weight: 1,
  dailyCap: null,
  version: 1,
});
/** A stored instant as the value of a datetime-local field, in the editor's own time zone. */
const local = (value: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

/** Studio → Pre-rolls: book sponsor and house spots shown to free viewers before full films. */
export default function PrerollStudio() {
  const [spots, setSpots] = useState<Spot[]>([]);
  const [limits, setLimits] = useState({ maxSeconds: 30, skipAfterSeconds: 5 });
  const [editing, setEditing] = useState("");
  const [form, setForm] = useState<Form>(empty);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    const response = await fetch("/api/studio/prerolls", { cache: "no-store" });
    const payload = (await response.json().catch(() => ({}))) as {
      spots?: Spot[];
      settings?: { maxSeconds: number; skipAfterSeconds: number };
      message?: string;
    };
    if (!response.ok || !payload.spots) {
      setError(payload.message ?? "Pre-rolls could not be loaded.");
      return;
    }
    setError("");
    setSpots(payload.spots);
    if (payload.settings) setLimits(payload.settings);
  }, []);
  useEffect(() => {
    // Data arrives asynchronously after the page is mounted.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm({ ...form, [key]: value });

  async function save(event: FormEvent) {
    event.preventDefault();
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const body = {
        ...form,
        startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
        endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
        expectedVersion: form.version,
      };
      const response = await fetch(
        editing ? `/api/studio/prerolls/${encodeURIComponent(editing)}` : "/api/studio/prerolls",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as { message?: string };
      if (!response.ok) throw new Error(payload.message ?? "The spot could not be saved.");
      setNotice(editing ? "Spot updated." : "Spot booked.");
      setEditing("");
      setForm(empty());
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The spot could not be saved.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <main className="partnerStudioShell">
      <aside className="partnerStudioRail">
        <Link className="studioBrand" href="/" aria-label="TNGO TV home">
          <img src="/branding/tngo-white.png" alt="TNGO" />
          <span>STUDIO</span>
        </Link>
        <nav aria-label="Operations Room navigation">
          <Link href="/studio">Control room</Link>
          <Link href="/studio/partners">Partner messages</Link>
          <Link className="current" href="/studio/prerolls">
            Pre-rolls
          </Link>
          <Link href="/">Viewer experience</Link>
        </nav>
        <div className="partnerStudioBoundary">
          <b>FREE VIEWERS ONLY</b>
          <span>
            One spot before a free full film, {limits.maxSeconds} seconds at most, Skip after{" "}
            {limits.skipAfterSeconds}. Members never see pre-rolls. No ad network.
          </span>
        </div>
      </aside>
      <div className="partnerStudioMain">
        <header className="partnerStudioHeader">
          <div>
            <p>OPERATIONS ROOM · FREE TIER</p>
            <h1>Pre-rolls</h1>
          </div>
          <div>
            <button type="button" disabled={working} onClick={() => void refresh()}>
              Refresh
            </button>
            <button
              type="button"
              disabled={working}
              onClick={() => {
                setEditing("");
                setForm(empty());
              }}
            >
              New spot
            </button>
          </div>
        </header>
        {error && (
          <div className="partnerStudioAlert error" role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className="partnerStudioAlert success" role="status">
            {notice}
          </div>
        )}
        <section className="partnerStudioWorkspace">
          <form className="partnerStudioPanel partnerMessageForm" onSubmit={save}>
            <fieldset className="partnerDraftFields" disabled={working}>
              <div className="partnerStudioPanelHead">
                <div>
                  <p>SPOT</p>
                  <h2>{editing ? "Edit spot" : "Book a spot"}</h2>
                </div>
                <span>{editing ? `Version ${form.version}` : "Draft first"}</span>
              </div>
              <div className="partnerFieldPair">
                <label>
                  Type
                  <select
                    value={form.kind}
                    onChange={(event) => set("kind", event.target.value as Form["kind"])}
                  >
                    <option value="sponsor">Sponsor (direct-sold)</option>
                    <option value="house">TNGO house spot</option>
                  </select>
                </label>
                <label>
                  Status
                  <select
                    value={form.status}
                    onChange={(event) => set("status", event.target.value as Form["status"])}
                  >
                    <option value="draft">Draft</option>
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                    <option value="archived">Archived</option>
                  </select>
                </label>
              </div>
              <div className="partnerFieldPair">
                <label>
                  Internal name
                  <input
                    required
                    maxLength={120}
                    value={form.internalName}
                    onChange={(event) => set("internalName", event.target.value)}
                  />
                </label>
                <label>
                  Sponsor name
                  <input
                    maxLength={80}
                    disabled={form.kind === "house"}
                    required={form.kind === "sponsor"}
                    value={form.kind === "house" ? "TNGO TV" : form.advertiserName}
                    onChange={(event) => set("advertiserName", event.target.value)}
                  />
                </label>
              </div>
              <label>
                Video media id (processed in the TNGO library, {limits.maxSeconds} seconds or
                shorter)
                <input
                  required
                  maxLength={120}
                  value={form.mediaId}
                  onChange={(event) => set("mediaId", event.target.value.trim())}
                />
              </label>
              <div className="partnerFieldPair">
                <label>
                  Button label (optional)
                  <input
                    maxLength={40}
                    value={form.ctaLabel}
                    onChange={(event) => set("ctaLabel", event.target.value)}
                  />
                </label>
                <label>
                  Destination (https address or tngo.tv path)
                  <input
                    maxLength={500}
                    value={form.destinationUrl}
                    onChange={(event) => set("destinationUrl", event.target.value)}
                  />
                </label>
              </div>
              <div className="partnerFieldPair three">
                <label>
                  Starts
                  <input
                    type="datetime-local"
                    value={form.startsAt}
                    onChange={(event) => set("startsAt", event.target.value)}
                  />
                </label>
                <label>
                  Ends
                  <input
                    type="datetime-local"
                    value={form.endsAt}
                    onChange={(event) => set("endsAt", event.target.value)}
                  />
                </label>
                <label>
                  Weight (1–100)
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={form.weight}
                    onChange={(event) => set("weight", Number(event.target.value))}
                  />
                </label>
              </div>
              <label>
                Daily cap (spots served per day, empty for none)
                <input
                  type="number"
                  min={1}
                  value={form.dailyCap ?? ""}
                  onChange={(event) =>
                    set("dailyCap", event.target.value ? Number(event.target.value) : null)
                  }
                />
              </label>
              <button className="partnerSave" type="submit">
                {editing ? "Save spot" : "Book spot"}
              </button>
            </fieldset>
          </form>
        </section>
        <section className="partnerStudioPanel partnerRegistry">
          <div className="partnerStudioPanelHead">
            <div>
              <p>LAST 30 DAYS</p>
              <h2>Spots</h2>
            </div>
            <span>{spots.length} booked</span>
          </div>
          <table>
            <thead>
              <tr>
                <th>Spot</th>
                <th>Status</th>
                <th>Served</th>
                <th>Started</th>
                <th>Completed</th>
                <th>Skipped</th>
                <th>Clicks</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {spots.map((spot) => (
                <tr key={spot.id}>
                  <td>
                    <b>{spot.internalName}</b>
                    <br />
                    {spot.kind === "sponsor" ? `Sponsored · ${spot.advertiserName}` : "From TNGO"}
                  </td>
                  <td>{spot.status}</td>
                  <td>{spot.served}</td>
                  <td>{spot.impressions}</td>
                  <td>{spot.completes}</td>
                  <td>{spot.skips}</td>
                  <td>{spot.clicks}</td>
                  <td>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(spot.id);
                        setForm({
                          ...spot,
                          ctaLabel: spot.ctaLabel ?? "",
                          destinationUrl: spot.destinationUrl ?? "",
                          startsAt: local(spot.startsAt),
                          endsAt: local(spot.endsAt),
                        });
                      }}
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </main>
  );
}
