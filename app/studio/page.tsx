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
  publicLive?: boolean;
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

type NeedsAction = {
  inReview: number;
  processingQueue: number;
  pendingInvitations: number;
  pendingVerifications: number;
  openReports: number;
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
  needsAction: NeedsAction;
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

const PAGE_SIZE = 10;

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
  needsAction: {
    inReview: 0,
    processingQueue: 0,
    pendingInvitations: 0,
    pendingVerifications: 0,
    openReports: 0,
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

  const [pipelineSearch, setPipelineSearch] = useState("");
  const [pipelineType, setPipelineType] = useState("all");
  const [pipelineStatus, setPipelineStatus] = useState("all");
  const [pipelinePage, setPipelinePage] = useState(1);

  const [channelSearch, setChannelSearch] = useState("");
  const [channelTypeFilter, setChannelTypeFilter] = useState("all");
  const [channelStateFilter, setChannelStateFilter] = useState("all");
  const [channelPage, setChannelPage] = useState(1);
  const [featuredWatchId, setFeaturedWatchId] = useState("");

  const loadOverview = useCallback(async () => {
    setError("");
    const [response, featuredResponse] = await Promise.all([
      fetch("/api/studio/overview", { cache: "no-store" }),
      fetch("/api/studio/watch-featured", { cache: "no-store" }).catch(() => null),
    ]);
    const payload = (await response.json()) as Partial<Overview> & {
      message?: string;
    };
    if (!response.ok) throw new Error(payload.message ?? "Studio data could not be loaded.");
    const normalized: Overview = {
      initialized: Boolean(payload.initialized),
      stats: { ...emptyOverview.stats, ...(payload.stats ?? {}) },
      needsAction: { ...emptyOverview.needsAction, ...(payload.needsAction ?? {}) },
      channels: Array.isArray(payload.channels) ? payload.channels : [],
      titles: Array.isArray(payload.titles) ? payload.titles : [],
      programmes: Array.isArray(payload.programmes) ? payload.programmes : [],
      destinations: Array.isArray(payload.destinations) ? payload.destinations : [],
      audit: Array.isArray(payload.audit) ? payload.audit : [],
    };
    setOverview(normalized);
    setChannelId((current) => current || normalized.channels[0]?.id || "");
    if (featuredResponse?.ok) {
      const featuredBody = (await featuredResponse.json()) as { mediaId?: string | null };
      setFeaturedWatchId(featuredBody.mediaId ?? "");
    }
  }, []);

  const saveWatchFeatured = async () => {
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/studio/watch-featured", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mediaId: featuredWatchId || null }),
      });
      const payload = (await response.json()) as { message?: string };
      if (!response.ok) throw new Error(payload.message ?? "Featured film could not be saved.");
      setNotice("Watch featured film updated.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Featured film could not be saved.");
    } finally {
      setWorking(false);
    }
  };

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

  const setupComplete = useMemo(
    () => [
      ["Tenant boundary", overview.initialized ? "Active" : "Waiting"],
      ["Editorial audit", overview.initialized ? "Append-only" : "Waiting"],
      ["Verified brand channels", String(overview.stats.channels)],
      ["Media uploads", String(overview.stats.mediaUploads)],
      ["Processing queue", String(overview.stats.processingQueue)],
    ],
    [
      overview.initialized,
      overview.stats.channels,
      overview.stats.mediaUploads,
      overview.stats.processingQueue,
    ],
  );

  const pipelineRows = useMemo(() => {
    const combined = [
      ...overview.titles.map((item) => ({
        id: item.id,
        title: item.title,
        channelName: item.channelName,
        type: item.format,
        status: item.status,
        rightsConfirmed: item.rightsConfirmed,
      })),
      ...overview.programmes.map((programme) => ({
        id: programme.id,
        title: programme.title,
        channelName: programme.channelName,
        type: "Programme",
        status: programme.status,
        rightsConfirmed: Boolean(programme.rightsConfirmed),
      })),
    ];
    const needle = pipelineSearch.trim().toLowerCase();
    return combined.filter((row) => {
      if (pipelineType !== "all" && row.type.toLowerCase() !== pipelineType) return false;
      if (pipelineStatus !== "all" && row.status.toLowerCase() !== pipelineStatus) return false;
      if (!needle) return true;
      return (
        row.title.toLowerCase().includes(needle) || row.channelName.toLowerCase().includes(needle)
      );
    });
  }, [overview.titles, overview.programmes, pipelineSearch, pipelineType, pipelineStatus]);

  const pipelineTotalPages = Math.max(1, Math.ceil(pipelineRows.length / PAGE_SIZE));
  const currentPipelinePage = Math.min(pipelinePage, pipelineTotalPages);
  const visiblePipeline = pipelineRows.slice(
    (currentPipelinePage - 1) * PAGE_SIZE,
    currentPipelinePage * PAGE_SIZE,
  );

  const filteredChannels = useMemo(() => {
    const needle = channelSearch.trim().toLowerCase();
    return overview.channels.filter((channel) => {
      const kind = channel.channelType.toLowerCase();
      if (channelTypeFilter === "brand" && !["manufacturer", "business"].includes(kind))
        return false;
      if (channelTypeFilter === "creator" && kind !== "creator") return false;
      if (channelTypeFilter === "tngo" && !kind.includes("tngo") && kind !== "editorial")
        return false;
      if (channelStateFilter === "live" && !channel.publicLive) return false;
      if (channelStateFilter === "draft" && channel.publicLive) return false;
      if (!needle) return true;
      return (
        channel.name.toLowerCase().includes(needle) ||
        channel.slug.toLowerCase().includes(needle) ||
        kind.includes(needle)
      );
    });
  }, [overview.channels, channelSearch, channelTypeFilter, channelStateFilter]);

  const channelTotalPages = Math.max(1, Math.ceil(filteredChannels.length / PAGE_SIZE));
  const currentChannelPage = Math.min(channelPage, channelTotalPages);
  const visibleChannels = filteredChannels.slice(
    (currentChannelPage - 1) * PAGE_SIZE,
    currentChannelPage * PAGE_SIZE,
  );

  const actionItems = [
    ["Items in review", overview.needsAction.inReview, "/studio/media-review"],
    ["Processing queue", overview.needsAction.processingQueue, "/studio/processing"],
    ["Pending invitations", overview.needsAction.pendingInvitations, "/studio/invitations"],
    [
      "Verification requests",
      overview.needsAction.pendingVerifications,
      "/studio/community-verification",
    ],
    ["Open Social reports", overview.needsAction.openReports, "/studio/social-moderation"],
  ] as const;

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
            <button form="programme-form" type="submit" disabled={!overview.initialized || working}>
              Create programme
            </button>
          </div>
        </header>

        <nav className="operationsOverviewLinks" aria-label="Overview sections">
          <a href="#overview">Platform totals</a>
          <a href="#needs-action">Needs action</a>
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

            <section className="studioGrid single">
              <div className="studioPanel" id="needs-action">
                <div className="studioPanelHead">
                  <div>
                    <p className="studioKicker">ACTION QUEUES</p>
                    <h2>Needs action</h2>
                  </div>
                </div>
                <div className="studioNeedsAction">
                  {actionItems.map(([label, count, href]) => (
                    <Link
                      key={label}
                      href={href}
                      className={!loading && count === 0 ? "isZero" : undefined}
                    >
                      <span>{label}</span>
                      <strong>{loading ? "—" : count}</strong>
                    </Link>
                  ))}
                </div>
              </div>
            </section>

            <section className="studioGrid single">
              <div className="studioPanel" id="watch-featured">
                <div className="studioPanelHead">
                  <div>
                    <p className="studioKicker">WATCH CURATION</p>
                    <h2>Featured Watch film</h2>
                  </div>
                </div>
                <div className="studioFilterBar">
                  <select
                    aria-label="Featured Watch film"
                    value={featuredWatchId}
                    disabled={working || loading}
                    onChange={(event) => setFeaturedWatchId(event.target.value)}
                  >
                    <option value="">Automatic (newest published film)</option>
                    {overview.titles
                      .filter((item) => item.status === "live" && item.format === "Film")
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.title} · {item.channelName}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    disabled={working || loading}
                    onClick={() => void saveWatchFeatured()}
                  >
                    {working ? "Saving…" : "Save featured film"}
                  </button>
                </div>
              </div>
            </section>

            <section className="studioGrid">
              <div className="studioPanel pipeline" id="pipeline">
                <div className="studioPanelHead">
                  <div>
                    <p className="studioKicker">EDITORIAL WORKFLOW</p>
                    <h2>Content pipeline</h2>
                  </div>
                  <span>{pipelineRows.length} records</span>
                </div>
                <div className="studioFilterBar">
                  <input
                    type="search"
                    aria-label="Search content pipeline"
                    placeholder="Search titles or channels…"
                    value={pipelineSearch}
                    onChange={(event) => {
                      setPipelineSearch(event.target.value);
                      setPipelinePage(1);
                    }}
                  />
                  <select
                    aria-label="Filter pipeline by type"
                    value={pipelineType}
                    onChange={(event) => {
                      setPipelineType(event.target.value);
                      setPipelinePage(1);
                    }}
                  >
                    <option value="all">All types</option>
                    <option value="film">Films</option>
                    <option value="story">Stories</option>
                    <option value="programme">Programmes</option>
                  </select>
                  <select
                    aria-label="Filter pipeline by status"
                    value={pipelineStatus}
                    onChange={(event) => {
                      setPipelineStatus(event.target.value);
                      setPipelinePage(1);
                    }}
                  >
                    <option value="all">All statuses</option>
                    <option value="live">Live</option>
                    <option value="in_review">In review</option>
                    <option value="processing">Processing</option>
                    <option value="draft">Draft</option>
                  </select>
                </div>
                {visiblePipeline.length ? (
                  <>
                    <div className="studioTable" role="table" aria-label="Content pipeline">
                      <div className="studioTableRow studioTableHead" role="row">
                        <span>Name</span>
                        <span>Type</span>
                        <span>Status</span>
                        <span>Rights</span>
                      </div>
                      {visiblePipeline.map((item) => (
                        <div className="studioTableRow" role="row" key={item.id}>
                          <span>
                            <b>{item.title}</b>
                            <small>{item.channelName}</small>
                          </span>
                          <span>{item.type}</span>
                          <span>
                            <i className={`workflowStatus ${item.status}`}>
                              {item.status === "live" ? "Live" : display(item.status)}
                            </i>
                          </span>
                          <span>{item.rightsConfirmed ? "Confirmed" : "Required"}</span>
                        </div>
                      ))}
                    </div>
                    {pipelineTotalPages > 1 && (
                      <div className="studioPager" aria-label="Pipeline pagination">
                        <button
                          type="button"
                          disabled={currentPipelinePage <= 1}
                          onClick={() => setPipelinePage((p) => Math.max(1, p - 1))}
                        >
                          Previous
                        </button>
                        <span>
                          Page {currentPipelinePage} of {pipelineTotalPages}
                        </span>
                        <button
                          type="button"
                          disabled={currentPipelinePage >= pipelineTotalPages}
                          onClick={() =>
                            setPipelinePage((p) => Math.min(pipelineTotalPages, p + 1))
                          }
                        >
                          Next
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="studioEmpty">
                    <b>
                      {overview.titles.length + overview.programmes.length
                        ? "No matching records."
                        : "No titles yet."}
                    </b>
                    <span>
                      {overview.titles.length + overview.programmes.length
                        ? "Clear or adjust the filters above."
                        : "Brand films and Stories appear here once they are uploaded."}
                    </span>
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
                  Manage Mux live streams and simulcast destinations in{" "}
                  <Link href="/studio/broadcasts">Live Events</Link>.
                </p>
              </div>

              <div className="studioPanel readiness">
                <div className="studioPanelHead">
                  <div>
                    <p className="studioKicker">LIVE STATUS</p>
                    <h2>Platform status</h2>
                  </div>
                </div>
                {setupComplete.map(([label, state]) => (
                  <div className="readinessRow" key={label}>
                    <span>{label}</span>
                    <b>{state}</b>
                  </div>
                ))}
              </div>
            </section>

            <section className="studioGrid single">
              <div className="studioPanel wide" id="channels">
                <div className="studioPanelHead">
                  <div>
                    <p className="studioKicker">TENANT ISOLATION</p>
                    <h2>Channel registry</h2>
                  </div>
                  <span>
                    {filteredChannels.length} of {overview.channels.length} channels (
                    {overview.stats.channels} live on /brands)
                  </span>
                </div>
                <div className="studioFilterBar">
                  <input
                    type="search"
                    aria-label="Search channels"
                    placeholder="Search channels…"
                    value={channelSearch}
                    onChange={(event) => {
                      setChannelSearch(event.target.value);
                      setChannelPage(1);
                    }}
                  />
                  <select
                    aria-label="Filter channels by type"
                    value={channelTypeFilter}
                    onChange={(event) => {
                      setChannelTypeFilter(event.target.value);
                      setChannelPage(1);
                    }}
                  >
                    <option value="all">All channel types</option>
                    <option value="brand">Brand channels</option>
                    <option value="creator">Creators</option>
                    <option value="tngo">TNGO editorial</option>
                  </select>
                  <select
                    aria-label="Filter channels by public state"
                    value={channelStateFilter}
                    onChange={(event) => {
                      setChannelStateFilter(event.target.value);
                      setChannelPage(1);
                    }}
                  >
                    <option value="all">All states</option>
                    <option value="live">Live on /brands</option>
                    <option value="draft">Draft / hidden</option>
                  </select>
                </div>
                {visibleChannels.length ? (
                  <>
                    <div className="channelRegistry">
                      {visibleChannels.map((channel) => (
                        <article key={channel.id}>
                          <div>
                            <b>{channel.name}</b>
                            <span>{display(channel.channelType)}</span>
                            <em
                              className={`channelPublicState${channel.publicLive ? " isLive" : ""}`}
                            >
                              {channel.publicLive
                                ? "Live on /brands"
                                : display(channel.publishingStatus || "draft")}
                            </em>
                          </div>
                          <i>{display(channel.verificationStatus)}</i>
                          {channel.relationshipDisclosure && (
                            <small>
                              Relationship disclosure{" "}
                              {channel.relationshipDisclosureStatus ?? "draft"}
                            </small>
                          )}
                        </article>
                      ))}
                    </div>
                    {channelTotalPages > 1 && (
                      <div className="studioPager" aria-label="Channel registry pagination">
                        <button
                          type="button"
                          disabled={currentChannelPage <= 1}
                          onClick={() => setChannelPage((p) => Math.max(1, p - 1))}
                        >
                          Previous
                        </button>
                        <span>
                          Page {currentChannelPage} of {channelTotalPages}
                        </span>
                        <button
                          type="button"
                          disabled={currentChannelPage >= channelTotalPages}
                          onClick={() => setChannelPage((p) => Math.min(channelTotalPages, p + 1))}
                        >
                          Next
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="studioEmpty compact">
                    <b>No matching channels.</b>
                  </div>
                )}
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
