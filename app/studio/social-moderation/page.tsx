"use client";
import { useState } from "react";
import { DataState, socialApi, useSocialData } from "../../social/social-data";
import Link from "next/link";
import "../directory.css";
import "./moderation.css";

type Report = {
  id: string;
  target_type: string;
  target_id: string;
  target_name: string;
  message_body?: string;
  comment_flare_id?: string;
  comment_story_id?: string;
  reason: string;
  details: string;
  created_at: string;
};
function targetHref(r: Report) {
  return r.target_type === "comment"
    ? "/social/comments/" +
        (r.comment_flare_id ?? r.comment_story_id) +
        (r.comment_story_id ? "/story" : "")
    : r.target_type === "profile"
      ? "/social/profiles/" + r.target_id
      : r.target_type === "flare"
        ? "/social/flares/" + r.target_id
        : "/social/" + r.target_type + "s/" + r.target_id;
}

export default function SocialModeration() {
  const { data, error, reload } = useSocialData("moderation");
  const [selectedId, select] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const reports = (data?.reports ?? []) as Report[];
  const selected = reports.find((report) => report.id === selectedId) ?? reports[0];

  async function decide(action: string) {
    if (!selected || busy) return;
    if (action === "ban" && !confirm("Ban account?")) return;
    const message = action === "warn" ? prompt("Warning", selected.reason) : undefined;
    if (action === "warn" && !message?.trim()) return;
    setBusy(true);
    setFailure("");
    try {
      await socialApi("moderation/" + selected.id, { action, message });
      reload();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Moderation action failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="studioDirectory studioModeration">
      <p>TNGO Studio</p>
      <h1>Social moderation</h1>
      <section>
        <h2>Reports</h2>
        <DataState error={error} data={data} retry={reload} />
        <div>
          {reports.length ? (
            reports.map((report) => (
              <button
                type="button"
                className="moderationRow"
                key={report.id}
                disabled={busy}
                aria-pressed={report.id === selected?.id}
                onClick={() => {
                  select(report.id);
                  setFailure("");
                }}
              >
                <strong>{report.target_name || report.target_type}</strong> · {report.reason} ·{" "}
                {report.details} ·{" "}
                <time dateTime={report.created_at}>
                  {new Date(report.created_at).toLocaleString()}
                </time>
              </button>
            ))
          ) : data ? (
            <p className="moderationLine">No reports are waiting.</p>
          ) : null}
        </div>
      </section>
      {selected ? (
        <section>
          <h2>Report details</h2>
          <article>
            <h3>
              {selected.target_name} · {selected.target_type}
            </h3>
            <p>{selected.reason}</p>
            <p>{selected.details}</p>
            {selected.target_type === "message" ? (
              <blockquote>{selected.message_body}</blockquote>
            ) : (
              <Link href={targetHref(selected)}>Open</Link>
            )}
          </article>
          {failure && <p role="alert">{failure}</p>}
          <div className="moderationActions">
            {(["Accept", "Remove", "Warn", "Ban"] as const).map((label) => {
              const action = label.toLowerCase();
              if (action === "warn" && selected.target_type === "message") return null;
              return (
                <button
                  className="moderationAction"
                  type="button"
                  key={label}
                  disabled={busy}
                  onClick={() => void decide(action)}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}
    </main>
  );
}
