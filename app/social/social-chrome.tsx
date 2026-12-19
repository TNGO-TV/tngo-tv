"use client";
import type { ReactNode } from "react";
import { TNGO_ACTION_PATHS } from "../ui/tngo-action-icons";
import { SocialLink } from "./social-data";
import "./social-chrome.css";

type Destination = { key: string; label: string; href: string; icon: ReactNode };

export const ICONS = {
  feed: <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" />,
  discover: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="m15.5 8.5-2 5-5 2 2-5z" />
    </>
  ),
  bunker: TNGO_ACTION_PATHS.bunker,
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
  hit: TNGO_ACTION_PATHS.hit,
  miss: TNGO_ACTION_PATHS.miss,
  reply: (
    <path d="M5 6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5v8a1.5 1.5 0 0 1-1.5 1.5H11l-4 3.5V16h-.5A1.5 1.5 0 0 1 5 14.5z" />
  ),
  flip: TNGO_ACTION_PATHS.flip,
  save: TNGO_ACTION_PATHS.bunker,
  more: (
    <>
      <circle cx="6" cy="12" r="1.2" />
      <circle cx="12" cy="12" r="1.2" />
      <circle cx="18" cy="12" r="1.2" />
    </>
  ),
  back: <path d="M15 5 8 12l7 7" />,
  send: <path d="M4 12 20 4l-5 16-3.5-6.5zM11.5 13.5 20 4" />,
  image: (
    <>
      <rect x="3.5" y="5" width="17" height="14" />
      <circle cx="9" cy="10" r="1.8" />
      <path d="m4 18 5.5-5 4 3.5 2.5-2 4 3.5" />
    </>
  ),
  video: (
    <>
      <rect x="3.5" y="6" width="12.5" height="12" />
      <path d="m16 10.5 4.5-3v9l-4.5-3z" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" />
    </>
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  user: (
    <>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 19.5c1.2-3.3 3.8-5 7-5s5.8 1.7 7 5" />
    </>
  ),
};

export function Icon({ children, size = 22 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      className="sc-icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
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
 * Social's section bar. It sits under the shared site header (rendered by the root layout):
 * every section on desktop, and on a phone a slim bar plus a bottom tab bar.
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
    { key: "Feed", label: "Home Feed", href: "/social", icon: ICONS.feed },
    { key: "Flares", label: "Flares", href: "/social/flares", icon: ICONS.image },
    { key: "Stories", label: "Stories", href: "/social/stories", icon: ICONS.video },
    { key: "Discover", label: "Explore", href: "/social/discover", icon: ICONS.discover },
    { key: "Messages", label: "Messages", href: "/social/messages", icon: ICONS.messages },
    {
      key: "Notifications",
      label: "Notifications",
      href: "/social/notifications",
      icon: ICONS.notifications,
    },
    { key: "Profile", label: "Profile", href: profileHref, icon: ICONS.profile },
  ];
  const phone = [
    { ...destinations[0], label: "Home" },
    destinations[3],
    { key: "New Flare", label: "Create", href: "/social/create", icon: ICONS.add },
    destinations[1],
    destinations[6],
  ];
  return (
    <div className="socialShell sc">
      <header className="tngoHeader sc-mobileHead" aria-label="TNGO Social">
        <SocialLink className="sc-wordmark" href="/social" aria-label="TNGO Social">
          <img src="/branding/tngo-white-160.webp" width={80} height={32} alt="TNGO" />
          <span>Social</span>
        </SocialLink>
        <div className="sc-mobileActions">
          {[
            ["Search", "/social/discover", ICONS.search],
            ["Notifications", "/social/notifications", ICONS.notifications],
            ["Messages", "/social/messages", ICONS.messages],
          ].map(([label, href, icon]) => (
            <SocialLink key={String(label)} href={String(href)} aria-label={String(label)}>
              <Icon size={24}>{icon}</Icon>
            </SocialLink>
          ))}
        </div>
      </header>
      <div className="sc-workspace">
        <aside className="sc-sidebar">
          <SocialLink className="sc-wordmark" href="/social">
            <img src="/branding/tngo-white-160.webp" width={80} height={32} alt="TNGO" />
            <span>Social</span>
          </SocialLink>
          <nav className="sc-sideNav" aria-label="Social sections">
            {destinations.map((item) => (
              <SocialLink
                key={item.key}
                href={item.href}
                className="sc-sideLink"
                aria-current={active === item.key ? "page" : undefined}
              >
                <Icon size={24}>{item.icon}</Icon>
                <span>{item.label}</span>
              </SocialLink>
            ))}
          </nav>
          <SocialLink className="sc-primary sc-createPost" href="/social/create">
            <Icon size={24}>{ICONS.add}</Icon>Create Post / Flare
          </SocialLink>
          <SocialLink className="sc-sideLink" href="/social/bunker">
            <Icon size={24}>{ICONS.save}</Icon>Bunker
          </SocialLink>
          <SocialLink className="sc-sideLink" href="/social/settings">
            <Icon size={24}>{ICONS.settings}</Icon>Settings
          </SocialLink>
          {initial && (
            <SocialLink className="sc-sideIdentity" href={profileHref}>
              <span>{initial.slice(0, 1)}</span>
              <strong>{initial}</strong>
            </SocialLink>
          )}
          <p className="sc-sideNote">The conversation beyond the broadcast.</p>
        </aside>
        {children}
      </div>
      <nav className="sc-tabbar socialBottom" aria-label="Social phone navigation">
        {phone.map((item) => (
          <SocialLink
            key={item.key}
            href={item.href}
            className={item.key === "New Flare" ? "sc-tab sc-tabAdd" : "sc-tab"}
            aria-current={active === item.key ? "page" : undefined}
          >
            <Icon size={24}>{item.icon}</Icon>
            <span>{item.label}</span>
          </SocialLink>
        ))}
      </nav>
    </div>
  );
}
