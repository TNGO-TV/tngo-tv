"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { SocialLink } from "./social-data";
import "./social-chrome.css";

type Destination = { key: string; label: string; href: string; icon: ReactNode };

const ICONS = {
  feed: <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" />,
  discover: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="m15.5 8.5-2 5-5 2 2-5z" />
    </>
  ),
  bunker: <path d="M3.5 19.5h17M5.5 19.5V11L12 6.5l6.5 4.5v8.5M9.5 19.5v-4.5h5v4.5" />,
  notifications: <path d="M6.5 16.5v-5a5.5 5.5 0 0 1 11 0v5l1.5 2H5zM10 20.5a2.2 2.2 0 0 0 4 0" />,
  messages: (
    <path d="M4.5 6.5A1.5 1.5 0 0 1 6 5h12a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 18 16h-7.5l-4 3.5V16H6a1.5 1.5 0 0 1-1.5-1.5z" />
  ),
  profile: (
    <>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 19.5c1.2-3.3 3.8-5 7-5s5.8 1.7 7 5" />
    </>
  ),
  add: <path d="M12 5v14M5 12h14" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-4.5-4.5" />
    </>
  ),
};

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="sc-icon"
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** What each part of Social is, in a line, for people who are new to it. */
export const SOCIAL_SECTIONS = [
  { key: "Feed", text: "Flares from the people and brands you follow." },
  { key: "Discover", text: "Find members, creators, instructors and brands to follow." },
  { key: "Bunker", text: "The Flares you have saved, in one place." },
  { key: "Notifications", text: "Comments, Hits, Flips and new followers." },
] as const;

/**
 * Social's own navigation: a header with every section on desktop, and on a phone a slim top
 * bar plus a bottom tab bar. "TNGO TV" always leads back to the main site.
 */
export function SocialChrome({
  active,
  profileHref,
  initial,
  children,
}: {
  active: string;
  profileHref: string;
  initial?: string;
  children: ReactNode;
}) {
  const destinations: Destination[] = [
    { key: "Feed", label: "Feed", href: "/social", icon: ICONS.feed },
    { key: "Discover", label: "Discover", href: "/social/discover", icon: ICONS.discover },
    { key: "Bunker", label: "Bunker", href: "/social/bunker", icon: ICONS.bunker },
    {
      key: "Notifications",
      label: "Notifications",
      href: "/social/notifications",
      icon: ICONS.notifications,
    },
    { key: "Messages", label: "Messages", href: "/social/messages", icon: ICONS.messages },
  ];
  const phone: Destination[] = [
    destinations[0],
    destinations[1],
    { key: "New Flare", label: "New Flare", href: "/social/create", icon: ICONS.add },
    destinations[3],
    { key: "Profile", label: "Profile", href: profileHref, icon: ICONS.profile },
  ];
  return (
    <div className="socialShell sc">
      <header className="sc-header">
        <div className="sc-headerInner">
          <SocialLink className="sc-brand" href="/social" aria-label="TNGO Social home">
            <img
              src="/branding/tngo-white-160.webp"
              srcSet="/branding/tngo-white-160.webp 160w, /branding/tngo-white-380.webp 380w"
              sizes="88px"
              width={380}
              height={149}
              alt="TNGO"
            />
            <span className="sc-brandTag">Social</span>
          </SocialLink>
          <nav className="sc-nav" aria-label="Social">
            {destinations.map((item) => (
              <SocialLink
                key={item.key}
                href={item.href}
                className="sc-navLink"
                aria-current={active === item.key ? "page" : undefined}
              >
                <Icon>{item.icon}</Icon>
                {item.label}
              </SocialLink>
            ))}
          </nav>
          <div className="sc-actions">
            <Link prefetch={false} className="sc-ghost sc-desktop" href="/">
              TNGO TV
            </Link>
            <SocialLink className="sc-primary sc-desktop" href="/social/create">
              <Icon>{ICONS.add}</Icon>
              New Flare
            </SocialLink>
            <a className="sc-iconButton sc-phone" href="/search" aria-label="Search">
              <Icon>{ICONS.search}</Icon>
            </a>
            <Link prefetch={false} className="sc-tvPhone sc-phone" href="/">
              TNGO TV
            </Link>
            <SocialLink
              className="sc-avatar"
              href={profileHref}
              aria-label="Your profile"
              aria-current={active === "Profile" ? "page" : undefined}
            >
              {initial ? initial.slice(0, 1).toUpperCase() : <Icon>{ICONS.profile}</Icon>}
            </SocialLink>
          </div>
        </div>
      </header>
      {children}
      <nav className="sc-tabbar socialBottom" aria-label="Social phone navigation">
        {phone.map((item) => (
          <SocialLink
            key={item.key}
            href={item.href}
            className={item.key === "New Flare" ? "sc-tab sc-tabAdd" : "sc-tab"}
            aria-current={active === item.key ? "page" : undefined}
          >
            <Icon>{item.icon}</Icon>
            <span>{item.label}</span>
          </SocialLink>
        ))}
      </nav>
    </div>
  );
}
