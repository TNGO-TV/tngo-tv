import Link from "next/link";
import type { MediaRecord, PlanRecord, StudioArea } from "./page";

export function PortalIcon({ name }: { name: string }) {
  const marks: Record<string, string> = {
    imgSearch: "⌕",
    imgBell: "•",
    imgLayoutDashboard: "▦",
    imgUpload: "↑",
    imgUpload1: "↑",
    imgClipboardCheck: "✓",
    imgChartNoAxesCombined: "↗",
    imgChartNoAxesCombined1: "↗",
    imgCaptions: "CC",
    imgFileVideo: "▤",
    imgShieldCheck: "◇",
    imgInfo: "i",
  };
  return (
    <span className="bsPortalIcon" aria-hidden="true">
      {marks[name] || "•"}
    </span>
  );
}

export function mediaNeedsAttention(media: MediaRecord) {
  return (
    [media.processingStatus, media.playbackStatus].some((value) =>
      ["failed", "provider_error", "stream_error", "processing_failed"].includes(value || ""),
    ) ||
    !media.rightsConfirmed ||
    !media.publicReleaseConfirmed ||
    !["none", "owned", "licensed"].includes(media.musicRightsStatus || "")
  );
}

function mediaState(media: MediaRecord) {
  if (
    [media.processingStatus, media.playbackStatus].some((value) =>
      ["failed", "provider_error", "stream_error", "processing_failed"].includes(value || ""),
    )
  )
    return "Media retry required";
  if (!media.privatePlaybackReady) return "Preparing private playback";
  if (mediaNeedsAttention(media)) return "Rights action required";
  return media.workingEditorialStatus === "approved" ? "Editorial approved" : "Working draft";
}

function revision(value?: number) {
  return value ? String(value).padStart(2, "0") : "Not yet recorded";
}
function video(media: MediaRecord) {
  return ["video", "film"].includes(media.mediaKind || media.kind || "video");
}

type Props = {
  media: MediaRecord[];
  plans: PlanRecord[];
  creator: boolean;
  channelName: string;
  search: string;
  loading: boolean;
  unavailable: boolean;
  isOwner: boolean;
  canEdit: boolean;
  busy: boolean;
  selectArea: (area: StudioArea) => void;
  refresh: () => void;
  submitPlan: (plan: PlanRecord) => void;
};

export default function ChannelOperationsOverview(props: Props) {
  const {
    media,
    plans,
    creator,
    channelName,
    search,
    loading,
    unavailable,
    isOwner,
    canEdit,
    busy,
    selectArea,
    refresh,
    submitPlan,
  } = props;
  const films = media.filter(video);
  const published = films.filter(
    (item) =>
      item.releaseStatus === "public_preview" &&
      item.publicApprovedAt &&
      item.publishedEditorialVersion,
  );
  const working = films.filter(
    (item) =>
      !published.includes(item) ||
      (item.workingEditorialVersion || 0) > (item.publishedEditorialVersion || 0),
  );
  const attention = films.filter(mediaNeedsAttention);
  const matches = (title: string) =>
    title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
  const label = creator ? "CREATOR PORTAL" : "CHANNEL STUDIO";
  const empty = (message: string) => <p className="bsPortalEmpty">{message}</p>;
  const visibleWorking = working.filter((item) =>
    matches(item.workingEditorialTitle || item.title),
  );
  const visiblePublished = published.filter((item) =>
    matches(item.publishedEditorialTitle || item.title),
  );

  return (
    <div className="bsPortalOverview">
      <div className="bsPortalLead">
        <div>
          <p className="bsPortalEyebrow">{label} / OVERVIEW</p>
          <h1>YOUR WORK. ITS NEXT CHAPTER.</h1>
          <p>{channelName} · Follow submissions, prepare media and keep track of published work.</p>
        </div>
        <button className="bsPortalPrimary" type="button" onClick={() => selectArea("content")}>
          <PortalIcon name="imgUpload1" />
          {canEdit ? "Upload & submit" : "View content"}
        </button>
      </div>
      {loading ? (
        <div className="bsPortalPanel bsPortalEmpty" role="status">
          Loading your channel records…
        </div>
      ) : unavailable ? (
        <div className="bsPortalPanel bsPortalEmpty">
          <h2>Channel records could not be loaded</h2>
          <p>Retry to see the current submissions and publication state.</p>
          <button type="button" onClick={refresh}>
            Retry channel records
          </button>
        </div>
      ) : (
        <>
          <section className="bsPortalMetrics" aria-label="Channel overview">
            <article>
              <span>Working media</span>
              <strong>{String(working.length).padStart(2, "0")}</strong>
              <small>Private media and working editorial revisions</small>
            </article>
            <article>
              <span>Published films</span>
              <strong>{String(published.length).padStart(2, "0")}</strong>
              <small>Approved live editorial remains separate</small>
            </article>
            <article>
              <span>Plays · last 30 days</span>
              <strong aria-label="Not available">—</strong>
              <small>Performance data is not connected</small>
            </article>
          </section>
          <div className="bsPortalColumns">
            <div className="bsPortalStack">
              <section className="bsPortalPanel" aria-labelledby="working-heading">
                <header>
                  <h2 id="working-heading">Your working media</h2>
                  <button type="button" onClick={() => selectArea("submissions")}>
                    Submission review →
                  </button>
                </header>
                {visibleWorking.length ? (
                  <div className="bsPortalTableWrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Submission</th>
                          <th>Revision</th>
                          <th>Status</th>
                          <th>Next step</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleWorking.map((item) => (
                          <tr key={item.id}>
                            <th scope="row">{item.workingEditorialTitle || item.title}</th>
                            <td>{revision(item.workingEditorialVersion)}</td>
                            <td>{mediaState(item)}</td>
                            <td>
                              <button type="button" onClick={() => selectArea("content")}>
                                Open media →
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  empty(
                    search
                      ? "No working media matches your search."
                      : "No working media yet. Upload your first private film to begin.",
                  )
                )}
                <p className="bsPortalFootnote">
                  Studio owns publishing. A working editorial draft does not replace the approved
                  live version.
                </p>
              </section>
              <section className="bsPortalPanel" aria-labelledby="plans-heading">
                <header>
                  <h2 id="plans-heading">Distribution submissions</h2>
                  <button type="button" onClick={() => selectArea("distribution")}>
                    {canEdit ? "Create a draft →" : "View plans →"}
                  </button>
                </header>
                {plans.filter((plan) => matches(plan.title)).length ? (
                  <div className="bsPortalTableWrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Plan</th>
                          <th>Revision</th>
                          <th>Status</th>
                          <th>Next step</th>
                        </tr>
                      </thead>
                      <tbody>
                        {plans
                          .filter((plan) => matches(plan.title))
                          .map((plan) => {
                            const ready =
                              plan.destinationsReady === true &&
                              Boolean(plan.destinations?.length) &&
                              plan.destinations!.every(
                                (destination) => destination.status === "ready",
                              );
                            const canSubmit = canEdit && ready && plan.status === "draft";
                            return (
                              <tr key={plan.id}>
                                <th scope="row">{plan.title}</th>
                                <td>{revision(plan.revisionNumber)}</td>
                                <td>{plan.status.replaceAll("_", " ")}</td>
                                <td>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      canSubmit ? submitPlan(plan) : selectArea("distribution")
                                    }
                                  >
                                    {canSubmit ? "Submit exact version" : "Open review →"}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  empty(
                    search
                      ? "No distribution plans match your search."
                      : "No distribution plans yet. Ready media and a verified destination are required.",
                  )
                )}
                <p className="bsPortalFootnote">
                  Submission, screening and approval are recorded against the exact plan version.
                  They do not send it.
                </p>
              </section>
              <section className="bsPortalPanel" aria-labelledby="published-heading">
                <header>
                  <h2 id="published-heading">Published work</h2>
                  <span>Approved live revisions</span>
                </header>
                {visiblePublished.length ? (
                  <div className="bsPortalTableWrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Film</th>
                          <th>Live revision</th>
                          <th>Working revision</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visiblePublished.map((item) => (
                          <tr key={item.id}>
                            <th scope="row">{item.publishedEditorialTitle || item.title}</th>
                            <td>{revision(item.publishedEditorialVersion)}</td>
                            <td>{revision(item.workingEditorialVersion)}</td>
                            <td className="bsPortalAccent">Published</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  empty(
                    search
                      ? "No published films match your search."
                      : "No published films. Approved releases will appear here.",
                  )
                )}
                <button
                  className="bsPortalSecondary"
                  type="button"
                  onClick={() => selectArea("analytics")}
                >
                  <PortalIcon name="imgChartNoAxesCombined1" />
                  View analytics availability
                </button>
              </section>
            </div>
            <aside className="bsPortalStack" aria-label="Readiness and guidance">
              <section className="bsPortalPanel">
                <header>
                  <h2>Actionable feedback</h2>
                </header>
                <span className="bsPortalTag">
                  {attention.length} media item{attention.length === 1 ? "" : "s"} need attention
                </span>
                {attention.length ? (
                  <ul className="bsPortalFeedback">
                    {attention.slice(0, 3).map((item) => (
                      <li key={item.id}>
                        <strong>{item.workingEditorialTitle || item.title}</strong>
                        <span>{mediaState(item)}</span>
                        {item.processingErrorCode && (
                          <small>Processing receipt: {item.processingErrorCode}</small>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No media readiness actions are currently reported.</p>
                )}
                <button
                  className="bsPortalSecondary"
                  type="button"
                  onClick={() => selectArea("content")}
                >
                  Open media readiness
                </button>
                <button className="bsPortalTextButton" type="button" onClick={refresh}>
                  Refresh status
                </button>
              </section>
              <section className="bsPortalPanel">
                <header>
                  <h2>Submission essentials</h2>
                </header>
                <div className="bsPortalGuidance">
                  <PortalIcon name="imgFileVideo" />
                  <div>
                    <h3>Keep the original source</h3>
                    <p>Retain your master file and clearly identify each revision.</p>
                  </div>
                </div>
                <div className="bsPortalGuidance">
                  <PortalIcon name="imgShieldCheck" />
                  <div>
                    <h3>Document rights</h3>
                    <p>Record ownership, music permissions and the intended release.</p>
                  </div>
                </div>
                <div className="bsPortalGuidance">
                  <PortalIcon name="imgCaptions" />
                  <div>
                    <h3>Prepare captions</h3>
                    <p>Caption review must be completed with Studio before release.</p>
                  </div>
                </div>
                <Link className="bsPortalAccent" href="/legal/creators">
                  Read creator guidance ↗
                </Link>
              </section>
              {isOwner && (
                <section className="bsPortalPanel">
                  <header>
                    <h2>Studio review</h2>
                  </header>
                  <p>Review private editorial revisions and release readiness.</p>
                  <Link className="bsPortalSecondary" href="/studio/media-review">
                    Open review desk
                  </Link>
                </section>
              )}
            </aside>
          </div>
          <div className="bsPortalNotice">
            <PortalIcon name="imgInfo" />
            <p>
              Media stays private until the existing Studio release checks and publication approval
              are complete.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
