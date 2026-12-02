"use client";
import { useState } from "react";
import { DataState, socialApi, useSocialData } from "../../social/social-data";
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
export default function SocialModeration() {
  const { data, error, reload } = useSocialData("moderation"),
    [failure, setFailure] = useState(""),
    [busy, setBusy] = useState("");
  return (
    <main>
      <h1>Social moderation</h1>
      <DataState error={error} data={data} retry={reload} />
      {failure && <p role="alert">{failure}</p>}
      {data &&
        (data.reports as Report[]).map((r) => (
          <article key={r.id}>
            <h2>
              {r.target_name} · {r.target_type}
            </h2>
            <p>{r.reason}</p>
            <p>{r.details}</p>
            <time dateTime={r.created_at}>{new Date(r.created_at).toLocaleString()}</time>
            {r.target_type === "message" ? (
              <blockquote>{r.message_body}</blockquote>
            ) : (
              <a
                href={
                  r.target_type === "comment"
                    ? "/social/comments/" +
                      (r.comment_flare_id ?? r.comment_story_id) +
                      (r.comment_story_id ? "/story" : "")
                    : r.target_type === "profile"
                      ? "/social/profiles/" + r.target_id
                      : r.target_type === "flare"
                        ? "/social/flares/" + r.target_id
                        : "/social/" + r.target_type + "s/" + r.target_id
                }
              >
                Open
              </a>
            )}
            {(["accept", "remove", "warn", "ban"] as const)
              .filter((action) => r.target_type !== "message" || action !== "warn")
              .map((action) => (
                <button
                  disabled={!!busy}
                  key={action}
                  onClick={async () => {
                    if (action === "ban" && !confirm("Ban account?")) return;
                    setBusy(r.id);
                    setFailure("");
                    try {
                      const message = action === "warn" ? prompt("Warning", r.reason) : undefined;
                      if (action === "warn" && !message?.trim()) return;
                      await socialApi("moderation/" + r.id, { action, message });
                      reload();
                    } catch (e) {
                      setFailure((e as Error).message);
                    } finally {
                      setBusy("");
                    }
                  }}
                >
                  {action[0].toUpperCase() + action.slice(1)}
                </button>
              ))}
          </article>
        ))}
    </main>
  );
}
