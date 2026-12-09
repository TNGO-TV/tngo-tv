"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { OwnersPanel } from "./owners-panel";

type Channel = {
  id: string;
  name: string;
  slug: string;
  channelType: string;
  verificationStatus: string;
  publishingStatus: string;
  officialChannelDisclosure?: string | null;
  relationshipDisclosure?: string | null;
  relationshipDisclosureStatus?: string | null;
};

type Programme = {
  id: string;
  title: string;
  slug: string;
  classification: string;
  status: string;
  rightsConfirmed: number;
  updatedAt: string;
  channelName: string;
};

type BrandTitle = {
  id: string;
  title: string;
  channelName: string;
  format: string;
  status: "live" | "in_review" | "processing";
  rightsConfirmed: boolean;
  updatedAt: string;
};

type Destination = {
  id: string;
  name: string;
  provider: string;
  authMode: string;
  status: string;
  policyMode: string;
};

type Overview = {
  initialized: boolean;
  stats: {
    organizations: number;
    channels: number;
    films: number;
    stories: number;
    flares: number;
    inReview: number;
    liveEvents: number;
    mediaUploads: number;
    processingQueue: number;
    systemTestReady: number;
  };
  channels: Channel[];
  titles: BrandTitle[];
  programmes: Programme[];
  destinations: Destination[];
  audit: Array<{
    action: string;
    entityType: string;
    entityId: string;
    actorEmail: string;
    occurredAt: string;
  }>;
};

const classifications = [
  ["tngo_original", "TNGO Original"],
  ["independent_editorial", "Independent Editorial"],
  ["creator_published", "Creator Published"],
  ["manufacturer_published", "Official Brand Channel"],
  ["sponsored", "Sponsored"],
  ["firearms_101", "Firearms 101 / Safety"],
];

const emptyOverview: Overview = {
  initialized: false,
  stats: {
    organizations: 0,
    channels: 0,
    films: 0,
    stories: 0,
    flares: 0,
    inReview: 0,
    liveEvents: 0,
    mediaUploads: 0,
    processingQueue: 0,
    systemTestReady: 0,
  },
  channels: [],
  titles: [],
  programmes: [],
  destinations: [],
  audit: [],
};

function display(value: string) {
  return value.replaceAll("_", " ");
}

function formatTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default function StudioPage() {
  const [overview, setOverview] = useState<Overview>(emptyOverview);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [channelId, setChannelId] = useState("");
  const [title, setTitle] = useState("");
  const [classification, setClassification] = useState("tngo_original");
  const [synopsis, setSynopsis] = useState("");

  const loadOverview = useCallback(async () => {
    setError("");
    const response = await fetch("/api/studio/overview", { cache: "no-store" });
    const payload = (await response.json()) as Partial<Overview> & {
      message?: string;
    };
    if (!response.ok) throw new Error(payload.message ?? "Studio data could not be loaded.");
    const normalized: Overview = {
      initialized: Boolean(payload.initialized),
      stats: { ...emptyOverview.stats, ...(payload.stats ?? {}) },
      channels: Array.isArray(payload.channels) ? payload.channels : [],
      titles: Array.isArray(payload.titles) ? payload.titles : [],
      programmes: Array.isArray(payload.programmes) ? payload.programmes : [],
      destinations: Array.isArray(payload.destinations) ? payload.destinations : [],
      audit: Array.isArray(payload.audit) ? payload.audit : [],
    };
    setOverview(normalized);
    setChannelId((current) => current || normalized.channels[0]?.id || "");
  }, []);

  useEffect(() => {
    // The state update occurs after the network request resolves, not synchronously in the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadOverview()
      .catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : "Studio data could not be loaded."),
      )
      .finally(() => setLoading(false));
  }, [loadOverview]);

  const setup = async () => {
    setWorking(true);
    setError("");
    try {
      const response = await fetch("/api/studio/bootstrap", { method: "POST" });
      const payload = (await response.json()) as { message?: string };
      if (!response.ok) throw new Error(payload.message ?? "Studio setup failed.");
      await loadOverview();
      setNotice("TNGO Studio foundations and official channel media are in sync.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Studio setup failed.");
    } finally {
      setWorking(false);
    }
  };

  const createProgramme = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/studio/programmes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ channelId, title, classification, synopsis }),
      });
      const payload = (await response.json()) as {
        programme?: { title: string };
        message?: string;
      };
      if (!response.ok) throw new Error(payload.message ?? "Programme creation failed.");
      setTitle("");
      setSynopsis("");
      await loadOverview();
      setNotice(`${payload.programme?.title ?? "Programme"} was created as an auditable draft.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Programme creation failed.");
    } finally {
      setWorking(false);
    }
  };

  const installPlaybackTest = async () => {
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/studio/playback-test", { method: "POST" });
      const payload = (await response.json()) as {
        message?: string;
        archive?: { byteSize: number; sha256: string };
      };
      if (!response.ok)
        throw new Error(payload.message ?? "The playback check could not be installed.");
      await loadOverview();
      setNotice(
        `Owned playback check archived privately. ${payload.archive?.byteSize.toLocaleString() ?? "Media"} bytes verified by SHA-256.`,
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "The playback check could not be installed.",
      );
    } finally {
      setWorking(false);
    }
  };

  const setupComplete = useMemo(
    () => [
      ["Tenant boundary", overview.initialized ? "Active" : "Waiting"],
      ["Editorial audit", overview.initialized ? "Append-only" : "Waiting"],
      ["Owned media check", overview.stats.systemTestReady ? "Ready in R2" : "Not installed"],
      ["Manufacturer intake", "Resumable R2 active"],
      ["Production video engine", "Mux live + VOD active"],
      ["Native clients", "Shared API active"],
    ],
    [overview.initialized, overview.stats.systemTestReady],
  );

  return (
    <main className="studioShell">
      <div className="studioMain">
        <header className="studioHeader">
          <div>
            <p>PLATFORM OVERVIEW</p>
            <h1>Operations overview</h1>
          </div>
          <div className="studioHeaderActions">
            <Link className="livingRoomLink" href="/studio/intake">
              Upload media
            </Link>
            <Link className="livingRoomLink" href="/studio/media-review">
              Review media
            </Link>
            <Link className="livingRoomLink" href="/studio/partners">
              Manage placements
            </Link>
            {overview.initialized && (
              <button type="button" onClick={setup} disabled={working}>
                {working ? "Syncing…" : "Sync official media"}
              </button>
            )}
            <button form="programme-form" type="submit" disabled={!overview.initialized || working}>
              Create programme
            </button>
          </div>
        </header>

        <nav className="operationsOverviewLinks" aria-label="Overview sections">
          <a href="#overview">Platform totals</a>
          <a href="#pipeline">Content pipeline</a>
          <a href="#channels">Channels</a>
          <a href="#distribution">Distribution</a>
          <a href="#audit">Audit journal</a>
          {overview.initialized && <a href="#settings">Settings</a>}
        </nav>

        {error && (
          <div className="studioAlert error" role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className="studioAlert success" role="status">
            {notice}
          </div>
        )}

        {!overview.initialized && !loading ? (
          <section className="studioSetup">
            <p className="studioKicker">OWNED CORE</p>
            <h2>Start the real TNGO operating system.</h2>
            <p>
              This creates TNGO&apos;s tenant boundary, first-party channels, social destination
              controls, audit journal and reliable downstream-work queue. It does not connect or
              simulate a video, social or payment provider.
            </p>
            <button onClick={setup} disabled={working}>
              {working ? "Initialising…" : "Initialise TNGO Studio"}
            </button>
          </section>
        ) : (
          <>
            <section className="studioMetrics" id="overview" aria-label="Platform overview">
              {[
                ["Verified channels", overview.stats.channels],
                ["Films live", overview.stats.films],
                ["Stories live", overview.stats.stories],
                ["Flares live", overview.stats.flares],
                ["In review", overview.stats.inReview],
                ["Live events", overview.stats.liveEvents],
                ["Media masters", overview.stats.mediaUploads],
                ["Processing queue", overview.stats.processingQueue],
              ].map(([label, value]) => (
                <article key={String(label)} className={!loading && !value ? "isZero" : undefined}>
                  <span>{label}</span>
                  <strong>{loading ? "—" : value}</strong>
                </article>
              ))}
            </section>

            <section className="studioGrid">
              <div className="studioPanel pipeline" id="pipeline">
                <div className="studioPanelHead">
                  <div>
                    <p className="studioKicker">EDITORIAL WORKFLOW</p>
                    <h2>Content pipeline</h2>
                  </div>
                  <span>{overview.titles.length + overview.programmes.length} records</span>
                </div>
                {overview.titles.length + overview.programmes.length ? (
                  <div className="studioTable" role="table" aria-label="Content pipeline">
                    <div className="studioTableRow studioTableHead" role="row">
                      <span>Title</span>
                      <span>Type</span>
                      <span>Status</span>
                      <span>Rights</span>
                    </div>
                    {overview.titles.map((item) => (
                      <div className="studioTableRow" role="row" key={item.id}>
                        <span>
                          <b>{item.title}</b>
                          <small>{item.channelName}</small>
                        </span>
                        <span>{item.format}</span>
                        <span>
                          <i className={`workflowStatus ${item.status}`}>
                            {item.status === "live" ? "Live" : display(item.status)}
                          </i>
                        </span>
                        <span>{item.rightsConfirmed ? "Confirmed" : "Required"}</span>
                      </div>
                    ))}
                    {overview.programmes.map((programme) => (
                      <div className="studioTableRow" role="row" key={programme.id}>
                        <span>
                          <b>{programme.title}</b>
                          <small>{programme.channelName}</small>
                        </span>
                        <span>Programme</span>
                        <span>
                          <i className={`workflowStatus ${programme.status}`}>
                            {display(programme.status)}
                          </i>
                        </span>
                        <span>{programme.rightsConfirmed ? "Confirmed" : "Required"}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="studioEmpty">
                    <b>No titles yet.</b>
                    <span>Brand films and Stories appear here once they are uploaded.</span>
                  </div>
                )}
              </div>

              <form
                className="studioPanel createPanel"
                id="programme-form"
                onSubmit={createProgramme}
              >
                <div className="studioPanelHead">
                  <div>
                    <p className="studioKicker">NEW RECORD</p>
                    <h2>Create programme</h2>
                  </div>
                </div>
                <label>
                  Channel
                  <select
                    value={channelId}
                    onChange={(event) => setChannelId(event.target.value)}
                    required
                  >
                    {overview.channels.map((channel) => (
                      <option value={channel.id} key={channel.id}>
                        {channel.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Programme title
                  <input
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    maxLength={160}
                    required
                  />
                </label>
                <label>
                  Locked classification
                  <select
                    value={classification}
                    onChange={(event) => setClassification(event.target.value)}
                  >
                    {classifications.map(([value, label]) => (
                      <option value={value} key={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Synopsis
                  <textarea
                    value={synopsis}
                    onChange={(event) => setSynopsis(event.target.value)}
                    maxLength={2000}
                    rows={4}
                  />
                </label>
                <p className="formNote">
                  Classification permissions are enforced by the server. Manufacturer channels
                  cannot mark their own work as independent editorial.
                </p>
                <button type="submit" disabled={!channelId || !title.trim() || working}>
                  {working ? "Saving…" : "Create auditable draft"}
                </button>
              </form>
            </section>

            <section className="studioGrid lower">
              <div className="studioPanel" id="distribution">
                <div className="studioPanelHead">
                  <div>
                    <p className="studioKicker">LIVE CONTROL</p>
                    <h2>Distribution readiness</h2>
                  </div>
                </div>
                <div className="destinationList">
                  {!overview.destinations.length && (
                    <div className="studioEmpty compact">
                      <b>No distribution destinations yet.</b>
                    </div>
                  )}
                  {overview.destinations.map((destination) => (
                    <article key={destination.id}>
                      <div className={`destinationMark ${destination.provider}`}>
                        {destination.provider === "tngo" ? "T" : destination.name.charAt(0)}
                      </div>
                      <div>
                        <b>{destination.name}</b>
                        <span>{display(destination.authMode)}</span>
                      </div>
                      <i className={destination.status}>{display(destination.status)}</i>
                    </article>
                  ))}
                </div>
                <p className="panelFoot">
                  YouTube and Facebook are designed for OAuth automation. Instagram and X remain
                  operator-assisted until their documented live APIs support full provisioning.
                </p>
              </div>

              <div className="studioPanel readiness">
                <div className="studioPanelHead">
                  <div>
                    <p className="studioKicker">BUILD STATE</p>
                    <h2>Production boundaries</h2>
                  </div>
                </div>
                {Boolean(overview.stats.systemTestReady) && (
                  <video
                    controls
                    preload="none"
                    src="/api/studio/playback-test"
                    aria-label="Owner playback check"
                  />
                )}
                {setupComplete.map(([label, state]) => (
                  <div className="readinessRow" key={label}>
                    <span>{label}</span>
                    <b>{state}</b>
                  </div>
                ))}
                <button
                  className="playbackTestButton"
                  type="button"
                  onClick={installPlaybackTest}
                  disabled={working}
                >
                  {working
                    ? "Installing…"
                    : overview.stats.systemTestReady
                      ? "Re-verify owned playback check"
                      : "Install owned playback check"}
                </button>
                <p className="panelFoot">
                  Copies the TNGO-owned H.264/AAC test master into the private R2 archive, records
                  its SHA-256 digest for owner playback.
                </p>
              </div>
            </section>

            <section className="studioGrid single">
              <div className="studioPanel wide" id="channels">
                <div className="studioPanelHead">
                  <div>
                    <p className="studioKicker">TENANT ISOLATION</p>
                    <h2>Channel registry</h2>
                  </div>
                  <span>{overview.channels.length} channels</span>
                </div>
                <div className="channelRegistry">
                  {overview.channels.map((channel) => (
                    <article key={channel.id}>
                      <div>
                        <b>{channel.name}</b>
                        <span>{display(channel.channelType)}</span>
                      </div>
                      <i>{display(channel.verificationStatus)}</i>
                      {channel.relationshipDisclosure && (
                        <small>
                          Relationship disclosure {channel.relationshipDisclosureStatus ?? "draft"}
                        </small>
                      )}
                    </article>
                  ))}
                </div>
                <p className="panelFoot">
                  Creator, manufacturer, range and instructor tenants will receive scoped
                  membership—not access to TNGO&apos;s newsroom or one another&apos;s audience data.
                </p>
              </div>
            </section>

            <section className="studioGrid single">
              <div className="studioPanel" id="audit">
                <div className="studioPanelHead">
                  <div>
                    <p className="studioKicker">IMMUTABLE EVIDENCE</p>
                    <h2>Latest audit events</h2>
                  </div>
                </div>
                <div className="auditList">
                  {overview.audit.map((event, index) => (
                    <article key={`${event.entityId}-${event.occurredAt}-${index}`}>
                      <span>{event.action}</span>
                      <b>
                        {event.entityType} · {event.entityId.slice(-8)}
                      </b>
                      <small>{formatTime(event.occurredAt)}</small>
                    </article>
                  ))}
                </div>
              </div>
            </section>
            {overview.initialized && <OwnersPanel />}
          </>
        )}
      </div>
    </main>
  );
}
