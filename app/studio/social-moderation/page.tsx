"use client";
import { useState } from "react";
import { DataState, socialApi, useSocialData } from "../../social/social-data";
import Link from "next/link";
import { useViewport } from "../../device-hint";
import { frameTree, linkLine } from "../../figma-layouts/bind";
import { footerRoutes } from "../../figma-layouts/footer";
import type { RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/studio--social-moderation.json";
import "../directory.css";
import "./moderation.css";
import { displayText } from "../../../lib/domain/wireframe-text";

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
  const { device } = useViewport();
  const tree = frameTree((layouts as unknown as RouteLayouts)[device]);
  const content = tree.section("Content")!;
  const [eyebrow, title, list, details, footer] = tree.children(content);
  const [listTitle, table] = tree.children(list);
  const [columns, ...slots] = tree.children(table);
  const [detailsTitle, context, actions] = tree.children(details);
  const footerLine = tree.textIn(footer)!;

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
    <main className="studioDirectory studioModeration" data-figma-node={content.id}>
      <p data-figma-node={eyebrow.id}>{displayText(eyebrow.text)}</p>
      <h1 data-figma-node={title.id}>{displayText(title.text)}</h1>
      <section data-figma-node={list.id}>
        <h2 data-figma-node={listTitle.id}>{displayText(listTitle.text)}</h2>
        <DataState error={error} data={data} retry={reload} />
        <div data-figma-node={table.id}>
          <p className="moderationLine" data-figma-node={columns.id}>
            {displayText(columns.text)}
          </p>
          {reports.length
            ? reports.map((report) => (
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
            : slots.map((slot) => {
                const line = tree.textIn(slot)!;
                return (
                  <div className="moderationRow" key={slot.id} data-figma-node={slot.id}>
                    <p
                      className="moderationLine"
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
        <h2 data-figma-node={detailsTitle.id}>{displayText(detailsTitle.text)}</h2>
        {selected ? (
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
        ) : (
          <p
            className="moderationContext"
            style={{ minHeight: context.box?.[3] }}
            data-figma-node={context.id}
          >
            {displayText(context.text)}
          </p>
        )}
        {failure && <p role="alert">{failure}</p>}
        <div className="moderationActions" data-figma-node={actions.id}>
          {tree.children(actions).map((button) => {
            const label = tree.textIn(button)!;
            const action = label.text!.toLowerCase();
            if (action === "warn" && selected?.target_type === "message") return null;
            const caption = (
              <span data-figma-node={label.id} style={{ width: label.box?.[2] }}>
                {displayText(label.text)}
              </span>
            );
            if (!selected)
              return (
                <span
                  className="moderationAction"
                  aria-disabled="true"
                  key={button.id}
                  data-figma-node={button.id}
                >
                  {caption}
                </span>
              );
            return (
              <button
                className="moderationAction"
                type="button"
                key={button.id}
                data-figma-node={button.id}
                disabled={busy}
                onClick={() => void decide(action)}
              >
                {caption}
              </button>
            );
          })}
        </div>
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
