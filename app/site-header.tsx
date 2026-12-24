"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import Link from "./visitor-navigation";
import { HeaderAccount, headerSignInHref, useHeaderWorkspaces } from "./account/account-panel";
import { hasCustomerSession, subscribeCustomerSession } from "../lib/client/customer-session";
import { ChannelLinkIcon } from "./channels/channel-link-icons";
import "./site-header.css";

export type SiteNavItem = {
  readonly label: string;
  readonly href: string;
};

export type SiteNavGroup = {
  readonly id: string;
  readonly label: string;
  readonly href?: string;
  readonly alignEnd?: boolean;
  readonly items: readonly SiteNavItem[];
};

/** The one TNGO site header. The root page frame renders it once for every page except Studio. */
export const SITE_NAVIGATION: readonly SiteNavGroup[] = [
  {
    id: "watch",
    label: "Watch",
    items: [
      { label: "Feature Originals", href: "/watch" },
      { label: "Live Broadcasts", href: "/shooting-sports" },
      { label: "Brand Channels", href: "/brands" },
      { label: "Creators", href: "/creators" },
    ],
  },
  {
    id: "academy",
    label: "Academy",
    items: [
      { label: "On The Range", href: "/academy/skills-and-training" },
      { label: "Courses", href: "/academy" },
      { label: "Be an Instructor", href: "/academy/teach" },
    ],
  },
  { id: "news", label: "News", href: "/news", items: [] },
  { id: "social", label: "Social", href: "/social", items: [] },
  {
    id: "shop",
    label: "Shop Now",
    items: [
      { label: "Live Shopping", href: "/live-shopping" },
      { label: "Our Store", href: "/shop" },
    ],
  },
  {
    id: "contact",
    label: "Contact",
    alignEnd: true,
    items: [
      { label: "Support", href: "/contact#support" },
      { label: "Join Us", href: "/sign-up" },
      { label: "Advertise", href: "/advertise" },
      { label: "Pro Squad", href: "/creators/onboarding" },
      { label: "Contact", href: "/contact" },
    ],
  },
] as const;

export function currentSection(pathname: string, href: string) {
  const target = href.split(/[?#]/)[0] || "/";
  if (target === "/") return pathname === "/";
  return pathname === target || pathname.startsWith(target + "/");
}

export function activeNavGroup(pathname: string, group: SiteNavGroup) {
  if (group.href) return currentSection(pathname, group.href);
  return group.items.some((item) => currentSection(pathname, item.href));
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      className={open ? "tngoHeaderChevron isOpen" : "tngoHeaderChevron"}
      width="12"
      height="12"
      viewBox="0 0 24 24"
      preserveAspectRatio="xMidYMid meet"
      style={{ flexShrink: 0 }}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 8.5 12 15.5l7-7" />
    </svg>
  );
}

const socialProfiles = [
  { label: "X", href: "https://x.com/officialtngo" },
  { label: "Instagram", href: "https://www.instagram.com/tngo.tv" },
  { label: "YouTube", href: "https://www.youtube.com/@tngotv" },
];

const socialLaunch = Date.parse("2027-02-01T00:00:00Z");
function subscribeLaunch(update: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  function check() {
    const remaining = socialLaunch - Date.now();
    if (remaining <= 0) update();
    else timer = setTimeout(check, Math.min(remaining, 2147483647));
  }
  check();
  return () => clearTimeout(timer);
}

export function SiteHeader() {
  const pathname = usePathname() ?? "/";
  // The phone menu and desktop dropdown belong to the current page so navigation resets them closed.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const [desktopMenu, setDesktopMenu] = useState<{
    path: string;
    id: string;
    pinned: boolean;
  } | null>(null);
  const [mobileGroup, setMobileGroup] = useState<{ path: string; id: string } | null>(null);

  const menuOpen = openOn === pathname;
  const setMenuOpen = (open: boolean) => setOpenOn(open ? pathname : null);
  const activeDesktopId = desktopMenu?.path === pathname ? desktopMenu.id : null;
  const activeDesktopPinned = desktopMenu?.path === pathname ? desktopMenu.pinned : false;
  const activeMobileGroupId = mobileGroup?.path === pathname ? mobileGroup.id : null;

  const headerRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const signedIn = useSyncExternalStore(subscribeCustomerSession, hasCustomerSession, () => false);
  const registrationOpen = useSyncExternalStore(
    subscribeLaunch,
    () => Date.now() >= socialLaunch,
    () => false,
  );
  const navigation = SITE_NAVIGATION.map((group) =>
    group.id === "social" && !signedIn
      ? { ...group, href: registrationOpen ? "/sign-up" : "/#flares-app" }
      : group,
  );
  const workspaces = useHeaderWorkspaces(signedIn);

  useEffect(() => {
    if (!activeDesktopId) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) {
        setDesktopMenu(null);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [activeDesktopId]);

  const openHoverMenu = (id: string) => {
    setDesktopMenu((current) => {
      if (current && current.path === pathname && current.id === id && current.pinned) {
        return current;
      }
      return { path: pathname, id, pinned: false };
    });
  };

  const closeHoverMenu = (id: string) => {
    setDesktopMenu((current) => {
      if (current && current.path === pathname && current.id === id && !current.pinned) {
        return null;
      }
      return current;
    });
  };

  const toggleDesktopMenu = (id: string) => {
    setDesktopMenu((current) => {
      if (current && current.path === pathname && current.id === id) {
        return current.pinned ? null : { path: pathname, id, pinned: true };
      }
      return { path: pathname, id, pinned: true };
    });
  };

  const toggleMobileGroup = (id: string) => {
    setMobileGroup((current) =>
      current && current.path === pathname && current.id === id ? null : { path: pathname, id },
    );
  };

  return (
    <header
      ref={headerRef}
      className="tngoHeader"
      data-menu-open={menuOpen ? "true" : undefined}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        if (activeDesktopId) {
          const trigger = triggerRefs.current[activeDesktopId];
          setDesktopMenu(null);
          trigger?.focus();
          return;
        }
        if (menuOpen) {
          setMenuOpen(false);
          toggleRef.current?.focus();
        }
      }}
    >
      <div className="tngoHeaderUtility">
        <div>
          <Link href="/shop">Shop</Link>
          <Link href="/brands">Partners</Link>
          <Link href="/contact">Contact</Link>
        </div>
      </div>
      <div className="tngoHeaderInner">
        <Link prefetch={false} href="/" aria-label="TNGO TV home" className="tngoHeaderBrand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/branding/tngo-charcoal.png" alt="TNGO" width={112} height={45} />
        </Link>

        <form className="tngoHeaderSearch" role="search" action="/search" method="get">
          <input
            type="search"
            name="q"
            maxLength={100}
            placeholder="Search TNGO"
            aria-label="Search TNGO"
          />
          <button type="submit" aria-label="Submit search">
            <svg
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="10" cy="10" r="7" />
              <path d="m15 15 6 6" />
            </svg>
          </button>
        </form>
        <div className="tngoHeaderSocial">
          {socialProfiles.map((link) => (
            <Link
              forceJoin
              key={link.label}
              href={link.href}
              aria-label={link.label}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ChannelLinkIcon link={link} size={19} />
            </Link>
          ))}
        </div>
        <nav className="tngoHeaderNav" aria-label="Primary">
          <ul className="tngoHeaderNavList">
            {navigation.map((group) => {
              const isOpen = activeDesktopId === group.id;
              const isCurrent =
                group.id === "social"
                  ? currentSection(pathname, "/social")
                  : activeNavGroup(pathname, group);
              if (group.href)
                return (
                  <li key={group.id}>
                    <Link
                      className="tngoHeaderDropTrigger"
                      href={group.href}
                      data-active={isCurrent || undefined}
                      aria-current={isCurrent ? "page" : undefined}
                      onClick={() => setDesktopMenu(null)}
                    >
                      {group.label}
                    </Link>
                  </li>
                );
              const panelId = `tngo-nav-panel-${group.id}`;
              return (
                <li
                  key={group.id}
                  className="tngoHeaderDropItem"
                  data-open={isOpen ? "true" : undefined}
                  onPointerEnter={(event) => {
                    if (event.pointerType !== "touch") openHoverMenu(group.id);
                  }}
                  onPointerLeave={(event) => {
                    if (event.pointerType !== "touch") closeHoverMenu(group.id);
                  }}
                  onBlur={(event) => {
                    const next = event.relatedTarget as Node | null;
                    if (next && !event.currentTarget.contains(next)) {
                      setDesktopMenu((current) =>
                        current && current.path === pathname && current.id === group.id
                          ? null
                          : current,
                      );
                    }
                  }}
                >
                  <button
                    ref={(node) => {
                      triggerRefs.current[group.id] = node;
                    }}
                    type="button"
                    className="tngoHeaderDropTrigger"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    data-active={isCurrent ? "true" : undefined}
                    data-pinned={isOpen && activeDesktopPinned ? "true" : undefined}
                    onClick={() => toggleDesktopMenu(group.id)}
                  >
                    <span>{group.label}</span>
                    <ChevronIcon open={isOpen} />
                  </button>
                  <ul
                    id={panelId}
                    className={
                      group.alignEnd
                        ? "tngoHeaderDropPanel tngoHeaderDropPanelEnd"
                        : "tngoHeaderDropPanel"
                    }
                    hidden={!isOpen}
                    onClick={(event) => {
                      if ((event.target as HTMLElement).closest("a")) setDesktopMenu(null);
                    }}
                  >
                    {group.items.map((item) => {
                      const itemActive =
                        !item.href.includes("?") && currentSection(pathname, item.href);
                      return (
                        <li key={`${group.id}-${item.label}`}>
                          <Link
                            prefetch={false}
                            href={item.href}
                            className="tngoHeaderDropLink"
                            aria-current={itemActive ? "page" : undefined}
                          >
                            {item.label}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="tngoHeaderActions">
          <Link prefetch={false} href="/search" aria-label="Search TNGO" className="tngoHeaderIcon">
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              preserveAspectRatio="xMidYMid meet"
              style={{ flexShrink: 0 }}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m16 16 4.5 4.5" />
            </svg>
          </Link>
          <HeaderAccount />
          <button
            ref={toggleRef}
            type="button"
            className="tngoHeaderMenuToggle"
            aria-expanded={menuOpen}
            aria-controls="tngo-header-menu"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? "Close" : "Menu"}
          </button>
        </div>
      </div>

      <nav
        id="tngo-header-menu"
        className="tngoHeaderMenu"
        aria-label="Mobile navigation"
        hidden={!menuOpen}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a")) setMenuOpen(false);
        }}
      >
        <div className="tngoHeaderAccList">
          {navigation.map((group) => {
            const expanded = activeMobileGroupId === group.id;
            const isCurrent =
              group.id === "social"
                ? currentSection(pathname, "/social")
                : activeNavGroup(pathname, group);
            if (group.href)
              return (
                <Link
                  key={group.id}
                  href={group.href}
                  className="tngoHeaderAccTrigger"
                  aria-current={isCurrent ? "page" : undefined}
                >
                  {group.label}
                </Link>
              );
            const mobilePanelId = `tngo-mobile-panel-${group.id}`;
            return (
              <div key={group.id} className="tngoHeaderAccGroup">
                <button
                  type="button"
                  className="tngoHeaderAccTrigger"
                  aria-expanded={expanded}
                  aria-controls={mobilePanelId}
                  data-active={isCurrent ? "true" : undefined}
                  onClick={() => toggleMobileGroup(group.id)}
                >
                  <span>{group.label}</span>
                  <ChevronIcon open={expanded} />
                </button>
                <div id={mobilePanelId} className="tngoHeaderAccPanel" hidden={!expanded}>
                  {group.items.map((item) => {
                    const itemActive =
                      !item.href.includes("?") && currentSection(pathname, item.href);
                    return (
                      <Link
                        key={`${group.id}-${item.label}`}
                        prefetch={false}
                        href={item.href}
                        className="tngoHeaderAccLink"
                        aria-current={itemActive ? "page" : undefined}
                      >
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {workspaces.map((workspace, index) => (
          <a
            key={workspace.href}
            className={index ? "tngoHeaderMenuWorkspace" : "tngoHeaderMenuWorkspace isFirst"}
            href={workspace.href}
          >
            {workspace.label}
          </a>
        ))}

        {!signedIn && (
          <div className="tngoHeaderMenuAuth">
            <a className="tngoHeaderJoin tngoHeaderMenuJoin" href="/sign-up">
              Sign Up
            </a>
            <a className="tngoHeaderMenuSignIn" href={headerSignInHref(pathname)}>
              Log in
            </a>
          </div>
        )}
      </nav>
    </header>
  );
}
