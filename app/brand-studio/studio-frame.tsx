"use client";
import type { ReactNode } from "react";
import Link from "next/link";
import "./studio-tools.css";

/** The Studio areas, in the order of the tab row. "Invoices and payouts" is a link, not an
 * area. Zin.Zan shows only for channels TNGO has switched it on for (channels.zinzan_enabled). */
export const studioAreas = [
  ["overview", "Overview"],
  ["content", "Content"],
  ["submissions", "Submissions"],
  ["appearance", "Appearance"],
  ["distribution", "Distribution"],
  ["team", "Team"],
  ["analytics", "Analytics"],
  ["zinzan", "Zin.Zan"],
] as const;
export type StudioArea = (typeof studioAreas)[number][0];
export const isStudioArea = (value: string): value is StudioArea =>
  studioAreas.some(([id]) => id === value);
const labelForArea = new Map<StudioArea, string>(studioAreas.map(([id, label]) => [id, label]));

export type StudioTabs = {
  area: StudioArea;
  select: (area: StudioArea) => void;
  /** Where "Invoices and payouts" leads for this channel; null switches the tab off. */
  invoices: string | null;
  /** The one Zin.Zan switch: on for TNGO's founding brands, and for any channel TNGO's owner
   * switches it on for in Team (channels.zinzan_enabled). */
  zinzan: boolean;
};

/** Brand Studio and Channel Studio: the title, the tab row, and either the overview or one
 * tool in a panel titled with its name. Brand channels have no invoices tab; other channels
 * have no Zin.Zan tab. */
export function StudioFrame({
  kind,
  tabs,
  channelName,
  overview,
  tool,
}: {
  kind: "brand" | "channel";
  tabs: StudioTabs;
  channelName?: string;
  overview?: ReactNode;
  tool?: { heading?: string; body: ReactNode };
}) {
  const areas = studioAreas.filter(([id]) => id !== "zinzan" || (kind === "brand" && tabs.zinzan));
  return (
    <div className="tv-surface">
      <section className="tv-section">
        <div className="tv-container">
          <p className="tv-eyebrow">
            {channelName ? `TNGO Studio · ${channelName}` : "TNGO Studio"}
          </p>
          <h1 className="tv-h1">Channel Studio</h1>
          <nav className="studioTabs" aria-label="Studio areas">
            {areas.map(([id, label]) => (
              <button
                key={id}
                type="button"
                className="tv-chip"
                aria-pressed={tabs.area === id}
                onClick={() => tabs.select(id)}
              >
                {label}
              </button>
            ))}
            {kind === "channel" ? (
              tabs.invoices ? (
                <Link className="tv-chip" href={tabs.invoices} prefetch={false}>
                  Invoices and payouts
                </Link>
              ) : (
                <button type="button" className="tv-chip" disabled>
                  Invoices and payouts
                </button>
              )
            ) : null}
          </nav>
        </div>
      </section>
      <main className="tv-container studioBody">
        {tool ? (
          <section key={tabs.area} className="tv-panel stoPanel" aria-labelledby="studio-tool">
            <h2 id="studio-tool">{tool.heading ?? labelForArea.get(tabs.area)}</h2>
            <div className="studioTool">{tool.body}</div>
          </section>
        ) : (
          <div key="overview">{overview}</div>
        )}
      </main>
    </div>
  );
}
