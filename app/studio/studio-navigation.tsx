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
      { label: "Live Shopping", href: "/studio/live-shopping" },
      { label: "Shop Hotspots", href: "/studio/hotspots" },
      { label: "Upload Media", href: "/studio/intake" },
      { label: "Review & Release", href: "/studio/media-review" },
      { label: "Processing Health", href: "/studio/processing" },
    ],
  },
  {
    pillar: "OPERATIONS",
    items: [
      { label: "Brand Workspaces", href: "/studio/brands" },
      { label: "Brand Packs", href: "/studio/brand-packs" },
      { label: "TNGO TV Enquiries", href: "/studio/enquiries" },
      { label: "Channel Permissions", href: "/studio/channel-access" },
      { label: "Invitations", href: "/studio/invitations" },
      { label: "Accounts", href: "/studio/accounts" },
      { label: "Member Verification", href: "/studio/community-verification" },
      { label: "Social Moderation", href: "/studio/social-moderation" },
    ],
  },
  {
    pillar: "BUSINESS",
    items: [
      { label: "Advertising", href: "/studio/advertising" },
      { label: "Pre-rolls", href: "/studio/prerolls" },
      { label: "Settlements", href: "/studio/settlements" },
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

export function StudioNavigation() {
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const pathname = usePathname() ?? "/";
  const menuButton = React.useRef<HTMLButtonElement>(null);
  const sidebar = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    if (!drawerOpen || window.matchMedia("(min-width: 1024px)").matches) return;
    const links = () =>
      Array.from(sidebar.current?.querySelectorAll<HTMLElement>("a,button") ?? []);
    links()[0]?.focus();
    const handle = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
        menuButton.current?.focus();
      }
      if (event.key === "Tab") {
        const items = [menuButton.current, ...links()].filter((item): item is HTMLElement =>
          Boolean(item),
        );
        const first = items[0],
          last = items.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", handle);
    return () => document.removeEventListener("keydown", handle);
  }, [drawerOpen]);

  const activeItem =
    PILLAR_GROUPS.flatMap((group) => group.items).find((item) => isItemActive(pathname, item)) ??
    PILLAR_GROUPS[0].items[0];

  return (
    <>
      {/* Mobile / Tablet Top Bar */}
      <div className="operationsMobileBar">
        <div className="operationsMobileLeft">
          <button
            type="button"
            ref={menuButton}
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
            href={"/studio"}
            className="operationsMobileBrand"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/branding/tngo-charcoal.png" alt="TNGO" />
            <span className="operationsBadge">STUDIO</span>
          </Link>
        </div>
        <div className="operationsMobileRight">
          <span className="operationsMobileCurrent">{activeItem.label}</span>
          <Link
            onNavigate={guardStudioNavigation}
            prefetch={false}
            href="/"
            className="operationsSiteLink"
          >
            Website ↗
          </Link>
        </div>
      </div>

      {/* Grouped 4-Pillar Left Sidebar */}
      <aside
        ref={sidebar}
        id="operations-studio-sidebar"
        className={`operationsSidebar${drawerOpen ? " isOpen" : ""}`}
      >
        <div className="operationsSidebarHead">
          <Link
            onNavigate={guardStudioNavigation}
            prefetch={false}
            href={"/studio"}
            className="operationsBrand"
            onClick={() => setDrawerOpen(false)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/branding/tngo-charcoal.png" alt="TNGO" />
            <span className="operationsBadge">STUDIO</span>
          </Link>
          <p className="operationsSidebarSub">Production Studio</p>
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
                      href={item.href}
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
            href="/shop/cms"
            className="operationsSiteButton"
          >
            Open Store CMS ↗
          </Link>
          <Link
            onNavigate={guardStudioNavigation}
            prefetch={false}
            href="/"
            className="operationsSiteButton"
          >
            View live website ↗
          </Link>
        </div>
      </aside>
    </>
  );
}
