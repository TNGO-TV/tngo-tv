"use client";
import React, { type ReactNode } from "react";
import Link from "next/link";
import "./studio-tools.css";
import "./executive-dashboard.css";

export function DashboardShell({
  name,
  navigation,
  children,
  nestedContent = false,
}: {
  name: string;
  navigation: ReactNode;
  children: ReactNode;
  nestedContent?: boolean;
}) {
  const drawer = React.useRef<HTMLDialogElement>(null);
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  return (
    <div className="execDashboard tv-surface-light">
      <aside className="execSidebar">
        <div className="execSidebarHeading">
          <strong>TNGO</strong>
          <span>{name}</span>
        </div>
        {navigation}
      </aside>
      <div className="execMobileBar">
        <span>{name}</span>
        <button
          type="button"
          aria-expanded={drawerOpen}
          aria-haspopup="dialog"
          onClick={() => {
            setDrawerOpen(true);
            drawer.current?.showModal();
          }}
        >
          Open workspace menu
        </button>
      </div>
      <dialog
        className="execDrawer"
        aria-label={`${name} navigation`}
        ref={drawer}
        onClose={() => setDrawerOpen(false)}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a, button[aria-pressed]"))
            drawer.current?.close();
        }}
      >
        <div className="execSidebarHeading">
          <strong>{name}</strong>
          <button type="button" onClick={() => drawer.current?.close()}>
            Close menu
          </button>
        </div>
        {drawerOpen ? navigation : null}
      </dialog>
      {nestedContent ? (
        <div className="execNestedContent">{children}</div>
      ) : (
        <main className="execMain" id="main-content">
          {children}
        </main>
      )}
    </div>
  );
}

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
  const navigation = (
    <div className="execNavigation">
      <nav className="studioTabs" aria-label="Studio areas">
        <p>WORKSPACE</p>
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
          <>
            <p>ACCOUNT</p>
            {tabs.invoices ? (
              <Link className="tv-chip" href={tabs.invoices} prefetch={false}>
                Invoices and payouts
              </Link>
            ) : (
              <button type="button" className="tv-chip" disabled>
                Invoices and payouts
              </button>
            )}
          </>
        ) : null}
      </nav>
    </div>
  );
  return (
    <DashboardShell
      name={kind === "brand" ? "Brand Studio" : "Channel Studio"}
      navigation={navigation}
    >
      <header className="execHeader">
        <div>
          <h1 className="tv-h1">Channel Studio</h1>
          <p>{channelName ? `TNGO Studio · ${channelName}` : "TNGO Studio"}</p>
        </div>
      </header>
      {tool ? (
        <section key={tabs.area} className="tv-panel stoPanel" aria-labelledby="studio-tool">
          <h2 id="studio-tool">{tool.heading ?? labelForArea.get(tabs.area)}</h2>
          <div className="studioTool">{tool.body}</div>
        </section>
      ) : (
        <div key="overview">{overview}</div>
      )}
    </DashboardShell>
  );
}
