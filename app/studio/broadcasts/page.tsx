"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import "./broadcasts.css";
import { BROADCAST_INGEST, formatBroadcastSchedule } from "../../../lib/domain/broadcast-control";

const serviceHelp: Record<string, { where: string; href: string; note: string }> = {
  youtube: {
    where: "YouTube Studio → Create → Go live → Stream, then copy the stream key.",
    href: "https://www.youtube.com/live_dashboard",
    note: "YouTube does not allow live programmes that show firearm handling.",
  },
  facebook: {
    where:
      "Facebook Live Producer → choose the TNGO page → Streaming software → tick “Use a persistent stream key”, then copy the key.",
    href: "https://www.facebook.com/live/producer",
    note: "The persistent key keeps working for every broadcast.",
  },
  instagram: {
    where:
      "instagram.com on a computer → Create → Live video, then copy the stream URL and the stream key.",
    href: "https://www.instagram.com/",
    note: "Instagram issues a new key for every Live. Add it just before you go live.",
  },
  x: {
    where: "X Media Studio → Producer → Sources → Create source, then copy the RTMPS URL and key.",
    href: "https://studio.x.com/producer",
    note: "Media Studio Producer needs a Premium or verified organisation account.",
  },
};

type Profile = {
  id: string;
  provider: string;
  label: string;
  profileUrl: string;
  visibility: string;
  version: number;
};
type Destination = {
  id: string;
  provider: string;
  name: string;
  endpoint: string;
  status: string;
  policyAcknowledged: number;
  version: number;
};
type BroadcastEvent = {
  id: string;
  title: string;
  sourceType: string;
  scheduledFor?: string | null;
  status: string;
  playoutReady: number;
  destinationIds: string[];
  version: number;
};
type Data = {
  profiles: Profile[];
  destinations: Destination[];
  events: BroadcastEvent[];
  programmes: Array<{ id: string; title: string; status: string }>;
  executor: { prerecordedPlayoutConfigured: boolean; reason: string };
};
const empty: Data = {
  profiles: [],
  destinations: [],
  events: [],
  programmes: [],
  executor: { prerecordedPlayoutConfigured: false, reason: "" },
};

export default function BroadcastStudioPage() {
  const [data, setData] = useState<Data>(empty);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState("youtube");
  const [url, setUrl] = useState(BROADCAST_INGEST.youtube.defaultUrl ?? "");
  const [streamKey, setStreamKey] = useState("");
  const [title, setTitle] = useState("");
  const [sourceType, setSourceType] = useState("live_encoder");
  const [contentPolicy, setContentPolicy] = useState("general");
  const [selected, setSelected] = useState<string[]>([]);
  const [ack, setAck] = useState(false);
  const [programmeId, setProgrammeId] = useState("");
  const [scheduledFor, setScheduledFor] = useState("");
  const [revealed, setRevealed] = useState<{
    eventId: string;
    url: string;
    streamKey: string;
  } | null>(null);
  const [profileDrafts, setProfileDrafts] = useState<Record<string, string>>({});
  const eventCreateKey = useRef(crypto.randomUUID());
  const operationKeys = useRef(new Map<string, string>());
  const revocationKeys = useRef(new Map<string, string>());

  const load = useCallback(async () => {
    const response = await fetch("/api/studio/broadcasts", { cache: "no-store" });
    const body = (await response.json()) as Data & { message?: string };
    if (!response.ok) throw new Error(body.message);
    setData(body);
  }, []);

  useEffect(() => {
    // Data is updated only after the owner-scoped request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load().catch((reason) => setError(reason.message));
  }, [load]);

  useEffect(() => {
    const clearReveal = () => setRevealed(null);
    const clearWhenHidden = () => {
      if (document.visibilityState === "hidden") clearReveal();
    };
    window.addEventListener("pagehide", clearReveal);
    document.addEventListener("visibilitychange", clearWhenHidden);
    return () => {
      window.removeEventListener("pagehide", clearReveal);
      document.removeEventListener("visibilitychange", clearWhenHidden);
    };
  }, []);

  async function post(body: Record<string, unknown>, path = "/api/studio/broadcasts") {
    setRevealed(null);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as { message?: string };
      if (!response.ok) throw new Error(payload.message);
      await load();
      setNotice("Owner action saved.");
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Broadcast action failed.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function addDestination(event: FormEvent) {
    event.preventDefault();
    if (
      await post({
        action: "create_destination",
        provider,
        name: `${BROADCAST_INGEST[provider]?.label ?? provider} Live`,
        url,
        streamKey,
        policyAcknowledged: ack,
      })
    )
      setStreamKey("");
  }

  async function addEvent(event: FormEvent) {
    event.preventDefault();
    const success = await post({
      action: "create_event",
      title,
      sourceType,
      contentPolicy,
      destinationIds: selected,
      policyAcknowledged: ack,
      idempotencyKey: eventCreateKey.current,
      programmeId: sourceType === "prerecorded_programme" ? programmeId : undefined,
      scheduledFor:
        sourceType === "prerecorded_programme" ? new Date(scheduledFor).toISOString() : undefined,
    });
    if (success) eventCreateKey.current = crypto.randomUUID();
  }

  async function act(item: BroadcastEvent, action: string) {
    const signature = `${item.id}:${action}:${item.version}`;
    const key = operationKeys.current.get(signature) ?? crypto.randomUUID();
    operationKeys.current.set(signature, key);
    if (
      await post(
        { action, version: item.version, idempotencyKey: key },
        `/api/studio/broadcasts/${encodeURIComponent(item.id)}`,
      )
    )
      operationKeys.current.delete(signature);
  }

  async function reveal(item: BroadcastEvent) {
    setRevealed(null);
    const response = await fetch(`/api/studio/broadcasts/${encodeURIComponent(item.id)}/ingest`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirm: true, version: item.version }),
    });
    const payload = (await response.json()) as {
      ingest?: { url: string; streamKey: string };
      message?: string;
    };
    if (!response.ok || !payload.ingest)
      return setError(payload.message ?? "Encoder setup is unavailable.");
    setRevealed({ eventId: item.id, ...payload.ingest });
  }

  async function updateProfile(profile: Profile, visibility: "public" | "hidden") {
    await post({
      action: "update_profile",
      profileId: profile.id,
      profileUrl: profileDrafts[profile.id] ?? profile.profileUrl,
      visibility,
      version: profile.version,
    });
  }

  async function revoke(item: Destination) {
    setRevealed(null);
    setBusy(true);
    setError("");
    try {
      const key = revocationKeys.current.get(item.id) ?? crypto.randomUUID();
      revocationKeys.current.set(item.id, key);
      const response = await fetch(
        `/api/studio/broadcasts/destinations/${encodeURIComponent(item.id)}?version=${item.version}`,
        { method: "DELETE", headers: { "idempotency-key": key } },
      );
      const payload = (await response.json()) as { message?: string };
      if (!response.ok) throw new Error(payload.message);
      await load();
      revocationKeys.current.delete(item.id);
      setNotice("Destination revoked; provider disconnection can take up to 30 seconds.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Destination revocation failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="broadcastStudio">
      <header>
        <div>
          <p>OWNER ONLY · FIRST-PARTY CONTROL ROOM</p>
          <h1>Broadcast Studio</h1>
          <span>Live encoder simulcast and scheduled-screening readiness for TNGO Originals.</span>
        </div>
        <Link href="/studio" onClick={() => setRevealed(null)}>
          Back to Studio
        </Link>
      </header>
      {error && (
        <div className="broadcastAlert error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="broadcastAlert" role="status">
          {notice}
        </div>
      )}

      <section aria-labelledby="profiles-heading">
        <h2 id="profiles-heading">Official TNGO profiles</h2>
        <p>Public profile links do not authorize livestreaming or supply stream keys.</p>
        <div className="broadcastProfiles">
          {data.profiles.map((profile) => (
            <span key={profile.id}>
              <a href={profile.profileUrl} target="_blank" rel="noreferrer">
                {profile.label}
              </a>
              <label>
                Public profile URL
                <input
                  value={profileDrafts[profile.id] ?? profile.profileUrl}
                  onChange={(event) =>
                    setProfileDrafts((current) => ({
                      ...current,
                      [profile.id]: event.target.value,
                    }))
                  }
                />
              </label>
              <button
                onClick={() =>
                  void updateProfile(profile, profile.visibility as "public" | "hidden")
                }
              >
                Save URL
              </button>
              <button
                onClick={() =>
                  void updateProfile(profile, profile.visibility === "public" ? "hidden" : "public")
                }
              >
                {profile.visibility === "public" ? "Hide" : "Show"}
              </button>
            </span>
          ))}
        </div>
        <button disabled={busy} onClick={() => void post({ action: "initialize_profiles" })}>
          Load default TNGO social profiles
        </button>
      </section>

      <section aria-labelledby="destinations-heading">
        <h2 id="destinations-heading">Secure destinations</h2>
        <p>
          Paste each service&apos;s stream key here. Keys are encrypted server-side and never shown
          again.
        </p>
        <form onSubmit={addDestination} aria-label="Add secure simulcast destination">
          <label>
            Service
            <select
              value={provider}
              onChange={(event) => {
                setProvider(event.target.value);
                setUrl(BROADCAST_INGEST[event.target.value]?.defaultUrl ?? "");
              }}
            >
              {Object.entries(BROADCAST_INGEST).map(([id, service]) => (
                <option key={id} value={id}>
                  {service.label}
                </option>
              ))}
            </select>
          </label>
          <p className="broadcastServiceHelp">
            <a href={serviceHelp[provider]?.href} target="_blank" rel="noreferrer">
              Open {BROADCAST_INGEST[provider]?.label}
            </a>{" "}
            {serviceHelp[provider]?.where} {serviceHelp[provider]?.note}
          </p>
          <label>
            Server URL
            <input
              required
              value={url}
              placeholder="rtmps://…"
              onChange={(event) => setUrl(event.target.value)}
            />
          </label>
          <label>
            Stream key
            <input
              required
              type="password"
              autoComplete="new-password"
              value={streamKey}
              onChange={(event) => setStreamKey(event.target.value)}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={ack}
              onChange={(event) => setAck(event.target.checked)}
            />{" "}
            I verified account eligibility and destination policy.
          </label>
          <button disabled={busy || !ack}>Save destination</button>
        </form>
        <ul>
          {data.destinations.map((item) => (
            <li key={item.id}>
              <div>
                <b>{item.name}</b>
                <span>
                  {item.endpoint} · {item.status}
                </span>
              </div>
              <button
                disabled={busy || item.status === "revoked"}
                onClick={() => void revoke(item)}
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="broadcasts-heading">
        <h2 id="broadcasts-heading">Broadcasts and screenings</h2>
        {sourceType === "prerecorded_programme" && !data.executor.prerecordedPlayoutConfigured && (
          <p className="broadcastBlocked">
            Scheduled prerecorded screening is not operational: {data.executor.reason}
          </p>
        )}
        <form onSubmit={addEvent} aria-label="Create live broadcast draft">
          <label>
            Title
            <input
              required
              minLength={4}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label>
            Source
            <select value={sourceType} onChange={(event) => setSourceType(event.target.value)}>
              <option value="live_encoder">Live encoder</option>
              <option value="prerecorded_programme">Scheduled uploaded programme</option>
            </select>
          </label>
          {sourceType === "prerecorded_programme" && (
            <>
              <label>
                Programme
                <select
                  required
                  value={programmeId}
                  onChange={(event) => setProgrammeId(event.target.value)}
                >
                  <option value="">Select ready uploaded programme…</option>
                  {data.programmes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title} · {item.status}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Schedule in your local timezone
                <input
                  required
                  type="datetime-local"
                  value={scheduledFor}
                  onChange={(event) => setScheduledFor(event.target.value)}
                />
              </label>
            </>
          )}
          <label>
            Content policy
            <select
              value={contentPolicy}
              onChange={(event) => setContentPolicy(event.target.value)}
            >
              <option value="general">General content</option>
              <option value="firearm_handling">Shows firearm handling</option>
            </select>
          </label>
          <fieldset>
            <legend>Exact destinations</legend>
            {data.destinations.map((item) => (
              <label key={item.id}>
                <input
                  type="checkbox"
                  checked={selected.includes(item.id)}
                  onChange={(event) =>
                    setSelected((current) =>
                      event.target.checked
                        ? [...current, item.id]
                        : current.filter((id) => id !== item.id),
                    )
                  }
                />
                {item.name}
              </label>
            ))}
          </fieldset>
          <label>
            <input
              type="checkbox"
              checked={ack}
              onChange={(event) => setAck(event.target.checked)}
            />{" "}
            I acknowledge each selected platform policy. YouTube is blocked for firearm-handling
            live content.
          </label>
          <button
            disabled={
              busy ||
              !ack ||
              selected.length === 0 ||
              (sourceType === "prerecorded_programme" && (!programmeId || !scheduledFor))
            }
          >
            Create live broadcast draft
          </button>
        </form>
        <div className="broadcastEvents">
          {data.events.map((item) => (
            <article key={item.id}>
              <div>
                <b>{item.title}</b>
                <span>
                  {item.sourceType.replaceAll("_", " ")} ·{" "}
                  {item.status === "forwarding"
                    ? "forwarding enabled; awaiting encoder evidence"
                    : item.status}
                  {item.scheduledFor ? ` · ${formatBroadcastSchedule(item.scheduledFor)}` : ""}
                </span>
                {["provisioning", "starting"].includes(item.status) && (
                  <small>
                    Operation ownership is still active. Manually verify the Mux live stream and its
                    simulcast targets before operator-assisted recovery; retry cannot allocate
                    another live stream.
                  </small>
                )}
              </div>
              <div>
                <button
                  disabled={busy || item.status !== "draft"}
                  onClick={() => void act(item, "prepare")}
                >
                  Prepare
                </button>
                <button
                  disabled={
                    busy ||
                    item.status !== "prepared" ||
                    (item.sourceType === "prerecorded_programme" && !item.playoutReady)
                  }
                  onClick={() => void act(item, "arm")}
                >
                  Arm
                </button>
                <button
                  disabled={busy || item.status !== "armed"}
                  onClick={() => void act(item, "start")}
                >
                  Start forwarding
                </button>
                <button
                  disabled={
                    busy ||
                    !["prepared", "armed", "forwarding", "error", "stop_pending"].includes(
                      item.status,
                    )
                  }
                  onClick={() =>
                    void act(
                      item,
                      item.status === "error" || item.status === "stop_pending"
                        ? "reconcile"
                        : "stop",
                    )
                  }
                >
                  {item.status === "error" || item.status === "stop_pending"
                    ? "Reconcile stop"
                    : "Stop"}
                </button>
                {["prepared", "armed", "forwarding"].includes(item.status) && (
                  <button onClick={() => void reveal(item)}>Reveal encoder setup</button>
                )}
              </div>
              {revealed?.eventId === item.id && (
                <div className="broadcastIngest" role="region" aria-label="Ephemeral encoder setup">
                  <label>
                    Server
                    <input readOnly value={revealed.url} />
                  </label>
                  <label>
                    Stream key
                    <input readOnly type="password" value={revealed.streamKey} />
                  </label>
                  <button onClick={() => setRevealed(null)}>Hide and clear</button>
                </div>
              )}
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
