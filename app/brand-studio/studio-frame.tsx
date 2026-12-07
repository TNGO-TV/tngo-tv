"use client";
import React, { type ReactNode } from "react";
import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import "./studio-tools.css";

/** The Studio areas in owner order. "Invoices and payouts" is a link to settlements for
 * creators/instructors. Zin.Zan appears only for channels with channels.zinzan_enabled. */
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
  /** On for TNGO's founding brands, and for any channel TNGO's owner switches it on for. */
  zinzan: boolean;
};

const WORKSPACE_AREAS: readonly StudioArea[] = [
  "overview",
  "content",
  "submissions",
  "appearance",
  "distribution",
  "team",
  "analytics",
];

/** Unified 256px matte broadcast charcoal left sidebar shell for Brand, Channel, Creator, and Business Studio. */
export function StudioFrame({
  frames,
  tabs,
  overview,
  tool,
}: {
  frames: RouteLayouts;
  tabs: StudioTabs;
  overview?: ReactNode;
  tool?: { heading?: string; body: ReactNode };
}) {
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const isBrandStudio = frames?.route === "/brand-studio";
  const studioTitle = isBrandStudio ? "Brand Studio" : "Channel Studio";
  const activeHeading = tool?.heading ?? labelForArea.get(tabs.area) ?? "Overview";

  function handleSelect(area: StudioArea) {
    tabs.select(area);
    setDrawerOpen(false);
  }

  return (
    <div className="csShell">
      {/* Mobile / Tablet Top Bar */}
      <div className="csMobileBar">
        <div className="csMobileLeft">
          <button
            type="button"
            className="csMenuButton"
            aria-expanded={drawerOpen}
            aria-controls="channel-studio-sidebar"
            onClick={() => setDrawerOpen((open) => !open)}
          >
            {drawerOpen ? "Close" : "Menu"}
          </button>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className="csMobileBrand" aria-label="TNGO.TV home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/branding/tngo-white.png" alt="TNGO" />
            <span className="csBadge">STUDIO</span>
          </a>
        </div>
        <div className="csMobileRight">
          <span className="csMobileCurrent">{activeHeading}</span>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className="csSiteLink">
            Website ↗
          </a>
        </div>
      </div>

      {/* 256px Left Sidebar */}
      <aside
        id="channel-studio-sidebar"
        className={drawerOpen ? "csSidebar csSidebarOpen" : "csSidebar"}
      >
        <div className="csSidebarHead">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className="csBrand" aria-label="TNGO.TV home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/branding/tngo-white.png" alt="TNGO" />
            <span className="csBadge">STUDIO</span>
          </a>
          <p className="csSidebarSub">{studioTitle}</p>
        </div>

        <nav className="csNav" aria-label="Channel Studio sections">
          <div className="csGroup">
            <p className="csGroupLabel">WORKSPACE</p>
            <div className="csGroupLinks">
              {WORKSPACE_AREAS.map((area) => {
                const label = labelForArea.get(area) ?? area;
                const active = tabs.area === area;
                return (
                  <button
                    key={area}
                    type="button"
                    aria-pressed={active}
                    aria-current={active ? "page" : undefined}
                    onClick={() => handleSelect(area)}
                    className={active ? "csNavItem csNavItemActive" : "csNavItem"}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {tabs.zinzan || tabs.invoices || !isBrandStudio ? (
            <div className="csGroup">
              <p className="csGroupLabel">COMMERCE &amp; PAYOUTS</p>
              <div className="csGroupLinks">
                {tabs.zinzan ? (
                  <button
                    type="button"
                    aria-pressed={tabs.area === "zinzan"}
                    aria-current={tabs.area === "zinzan" ? "page" : undefined}
                    onClick={() => handleSelect("zinzan")}
                    className={tabs.area === "zinzan" ? "csNavItem csNavItemActive" : "csNavItem"}
                  >
                    Zin.Zan
                  </button>
                ) : null}
                {tabs.invoices ? (
                  <a href={tabs.invoices} className="csNavItem">
                    Invoices and payouts
                  </a>
                ) : !isBrandStudio ? (
                  <button type="button" disabled className="csNavItem csNavItemDisabled">
                    Invoices and payouts
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </nav>

        <div className="csSidebarFoot">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className="csSiteButton">
            View live website ↗
          </a>
        </div>
      </aside>

      {/* Spacious Main Workspace */}
      <main id="main-content" className="csWorkspace">
        <header className="csHeader">
          <p className="csHeaderKicker">{studioTitle.toUpperCase()}</p>
          <h1 className="csHeaderTitle">{activeHeading}</h1>
        </header>

        {tool ? (
          <div className="csPanel">
            {tabs.area === "zinzan" && !tool.body ? (
              <p className="csZinzanEmpty">
                Zin.Zan commerce placement and dealer routing controls connect here for enabled
                channels.
              </p>
            ) : (
              <div className="studioTool">{tool.body}</div>
            )}
          </div>
        ) : (
          (overview ?? null)
        )}
      </main>
    </div>
  );
}
