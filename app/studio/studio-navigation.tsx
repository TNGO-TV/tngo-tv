"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import "./studio-navigation.css";

type StudioNavItem = {
  label: string;
  href: string;
  match?: string[];
};

type StudioNavGroup = {
  pillar: string;
  items: StudioNavItem[];
};

const PILLAR_GROUPS: readonly StudioNavGroup[] = [
  {
    pillar: "STUDIO",
    items: [
      { label: "Overview", href: "/studio" },
      { label: "Live Events", href: "/studio/broadcasts" },
      { label: "Upload Media", href: "/studio/intake" },
      { label: "Review & Release", href: "/studio/media-review" },
      { label: "Processing Health", href: "/studio/processing" },
    ],
  },
  {
    pillar: "OPERATIONS",
    items: [
      { label: "Brand Workspaces", href: "/studio/brands" },
      { label: "Brand Enquiries", href: "/studio/enquiries" },
      { label: "Channel Permissions", href: "/studio/channel-access" },
      { label: "Brand Access", href: "/studio/brand-access" },
      { label: "Invitations", href: "/studio/invitations" },
      { label: "Accounts", href: "/studio/accounts" },
      { label: "Member Verification", href: "/studio/community-verification" },
      { label: "Social Moderation", href: "/studio/social-moderation" },
    ],
  },
  {
    pillar: "BUSINESS",
    items: [
      { label: "Commerce", href: "/studio/commerce" },
      { label: "Advertising", href: "/studio/advertising" },
      { label: "Partners", href: "/studio/partners" },
      { label: "Settlements", href: "/studio/settlements" },
      { label: "Merchandise", href: "/studio/merchandise" },
      { label: "Academy", href: "/studio/academy" },
    ],
  },
  {
    pillar: "CMS FOR WEBSITE",
    items: [
      { label: "Homepage", href: "/studio/homepage" },
      { label: "Newsroom", href: "/studio/news" },
      { label: "Sporting Calendar", href: "/studio/calendar" },
      { label: "Templates", href: "/studio/templates" },
    ],
  },
];

function guardStudioNavigation(event: { preventDefault(): void }) {
  // The same dirty-form listeners protect document exits and in-place tab changes.
  if (
    !window.dispatchEvent(new Event("beforeunload", { cancelable: true })) &&
    !window.confirm("Leave this page and discard unsaved changes?")
  ) {
    event.preventDefault();
  }
}

function isItemActive(pathname: string, item: StudioNavItem): boolean {
  if (item.href === "/studio") return pathname === "/studio";
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function StudioNavigation({
  inTemplates = false,
  studioHost = false,
}: { inTemplates?: boolean; studioHost?: boolean } = {}) {
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const current = usePathname() ?? "/";
  const pathname =
    studioHost && !/^\/studio(?:\/|$)/.test(current)
      ? "/studio" + (current === "/" ? "" : current)
      : current;
  const link = (path: string) =>
    studioHost ? "https://studio.tngo.tv" + (path.slice("/studio".length) || "/") : path;
  if (pathname === "/studio/templates" && !inTemplates) return null;

  const activeItem =
    PILLAR_GROUPS.flatMap((group) => group.items).find((item) => isItemActive(pathname, item)) ??
    PILLAR_GROUPS[0].items[0];

  if (inTemplates) {
    return (
      <header className="operationsNavigation operationsNavigationCompact">
        <div className="operationsIdentity">
          <Link
            onNavigate={guardStudioNavigation}
            prefetch={false}
            href={link("/studio")}
            className="operationsBrand"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/branding/tngo-white.png" alt="TNGO" />
            <span>Operations Studio</span>
          </Link>
          <Link
            onNavigate={guardStudioNavigation}
            prefetch={false}
            href={studioHost ? "https://tngo.tv/" : "/"}
          >
            View website ↗
          </Link>
        </div>
        <nav className="operationsTabs" aria-label="Operations Studio areas">
          {PILLAR_GROUPS.flatMap((group) => group.items).map((item) => (
            <Link
              prefetch={false}
              onNavigate={guardStudioNavigation}
              key={item.href}
              href={link(item.href)}
              aria-current={isItemActive(pathname, item) ? "page" : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </header>
    );
  }

  return (
    <>
      {/* Mobile / Tablet Top Bar */}
      <div className="operationsMobileBar">
        <div className="operationsMobileLeft">
          <button
            type="button"
            className="operationsMenuButton"
            aria-expanded={drawerOpen}
            aria-controls="operations-studio-sidebar"
            onClick={() => setDrawerOpen((open) => !open)}
          >
            {drawerOpen ? "Close" : "Menu"}
          </button>
          <Link
            onNavigate={guardStudioNavigation}
            prefetch={false}
            href={link("/studio")}
            className="operationsMobileBrand"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/branding/tngo-white.png" alt="TNGO" />
            <span className="operationsBadge">STUDIO</span>
          </Link>
        </div>
        <div className="operationsMobileRight">
          <span className="operationsMobileCurrent">{activeItem.label}</span>
          <Link
            onNavigate={guardStudioNavigation}
            prefetch={false}
            href={studioHost ? "https://tngo.tv/" : "/"}
            className="operationsSiteLink"
          >
            Website ↗
          </Link>
        </div>
      </div>

      {/* Grouped 4-Pillar Left Sidebar */}
      <aside
        id="operations-studio-sidebar"
        className={`operationsSidebar${drawerOpen ? " isOpen" : ""}`}
      >
        <div className="operationsSidebarHead">
          <Link
            onNavigate={guardStudioNavigation}
            prefetch={false}
            href={link("/studio")}
            className="operationsBrand"
            onClick={() => setDrawerOpen(false)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/branding/tngo-white.png" alt="TNGO" />
            <span className="operationsBadge">STUDIO</span>
          </Link>
          <p className="operationsSidebarSub">Operations Control Room</p>
        </div>

        <nav className="operationsSidebarNav" aria-label="Operations Studio areas">
          {PILLAR_GROUPS.map((group) => (
            <div key={group.pillar} className="operationsPillarGroup">
              <p className="operationsPillarLabel">{group.pillar}</p>
              <div className="operationsPillarLinks">
                {group.items.map((item) => {
                  const currentItem = isItemActive(pathname, item);
                  return (
                    <Link
                      key={item.href}
                      prefetch={false}
                      onNavigate={guardStudioNavigation}
                      href={link(item.href)}
                      aria-current={currentItem ? "page" : undefined}
                      onClick={() => setDrawerOpen(false)}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="operationsSidebarFoot">
          <Link
            onNavigate={guardStudioNavigation}
            prefetch={false}
            href={studioHost ? "https://tngo.tv/" : "/"}
            className="operationsSiteButton"
          >
            View live website ↗
          </Link>
        </div>
      </aside>
    </>
  );
}
