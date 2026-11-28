"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FoundationsHeader } from "./foundations-header";
import { AccountNavigation } from "./account/account-panel";
import { pageFrameForPath } from "./figma-page-registry";

type SiteHeaderProps = { home?: boolean; eventsAvailable?: boolean; foundations?: boolean };

export function SiteHeader({
  home = false,
  eventsAvailable = false,
  foundations = false,
}: SiteHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuToggle = useRef<HTMLButtonElement>(null);
  const discover = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();
  const destination = (hash: string) => `${home ? "" : "/"}#${hash}`;
  const brandsDestination = "/brands";
  function closeMenu() {
    setMenuOpen(false);
    if (discover.current) discover.current.open = false;
  }

  if (foundations || pageFrameForPath(pathname))
    return <FoundationsHeader accountNavigation={<AccountNavigation />} />;

  return (
    <header
      className={
        home
          ? "siteHeader homeFrameHeader"
          : foundations
            ? "siteHeader foundationsHeader"
            : "siteHeader"
      }
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          if (discover.current?.open) {
            discover.current.open = false;
            discover.current.querySelector("summary")?.focus();
          } else if (menuOpen) {
            setMenuOpen(false);
            menuToggle.current?.focus();
          }
        }
      }}
    >
      <a className="siteBrand" href={home ? "#top" : "/"} aria-label="TNGO TV home">
        <img
          className="siteBrandWordmark"
          src="/branding/tngo-white.png"
          srcSet="/branding/tngo-white-160.webp 160w, /branding/tngo-white-380.webp 380w"
          sizes="116px"
          alt="TNGO"
          width="1264"
          height="494"
        />
        <img
          className="siteBrandMark"
          src="/branding/tngo-icon.png"
          srcSet="/branding/tngo-icon.png 1x"
          alt=""
          width="493"
          height="493"
        />
      </a>
      {home && (
        <nav className="homeFrameNav" aria-label="Home">
          <a href="/watch">Watch</a>
          <a href="/academy">Academy</a>
          <Link prefetch={false} href="/news">
            News
          </Link>
        </nav>
      )}
      <button
        ref={menuToggle}
        className="mobileNavToggle"
        type="button"
        aria-expanded={menuOpen}
        aria-controls="primary-navigation"
        onClick={() => setMenuOpen(!menuOpen)}
        aria-label={menuOpen ? "Close menu" : "Menu"}
      >
        {home && <span className="homeFrameMenuLabel">{menuOpen ? "Close" : "Menu"}</span>}
        <svg
          className={home ? "homeFrameMenuIcon" : undefined}
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          aria-hidden="true"
        >
          {menuOpen ? <path d="m6 6 12 12M6 18 18 6" /> : <path d="M4 6h16M4 12h16M4 18h16" />}
        </svg>
      </button>
      <nav
        id="primary-navigation"
        className={`sitePrimaryNav ${menuOpen ? "isOpen" : ""}`}
        aria-label="Primary navigation"
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a")) closeMenu();
        }}
      >
        {foundations ? (
          [
            ["Home", "/"],
            ["Watch", "/watch"],
            ["Brands", "/brands"],
            ["Academy", "/academy"],
            ["News", "/news"],
          ].map(([label, href]) => (
            <Link
              key={href}
              prefetch={false}
              href={href}
              aria-current={
                (
                  href === "/"
                    ? pathname === href
                    : pathname === href || pathname.startsWith(href + "/")
                )
                  ? "page"
                  : undefined
              }
            >
              {label}
            </Link>
          ))
        ) : (
          <>
            <a
              href="/watch"
              aria-current={pathname.startsWith("/watch") ? "page" : undefined}
              className={home ? "isFeaturedDestination" : undefined}
            >
              Watch
            </a>
            <a href="/academy" aria-current={pathname.startsWith("/academy") ? "page" : undefined}>
              Academy
            </a>
            <Link
              prefetch={false}
              href="/news"
              aria-current={pathname.startsWith("/news") ? "page" : undefined}
            >
              News
            </Link>
            <a
              href="/account/community"
              aria-current={pathname === "/account/community" ? "page" : undefined}
            >
              Community
            </a>
            <details className="siteDiscover" ref={discover}>
              <summary>
                Explore <span aria-hidden="true">⌄</span>
              </summary>
              <div>
                <Link
                  prefetch={false}
                  href="/creators"
                  aria-current={pathname === "/creators" ? "page" : undefined}
                >
                  Creators
                </Link>
                <a
                  href={brandsDestination}
                  aria-current={
                    pathname === "/brands" || pathname.startsWith("/brands/") ? "page" : undefined
                  }
                >
                  Brands
                </a>
                <a
                  href="/shooting-sports"
                  aria-current={pathname === "/shooting-sports" ? "page" : undefined}
                >
                  Shooting Sports
                </a>
                {eventsAvailable && <a href={destination("events")}>Events</a>}
              </div>
            </details>
          </>
        )}
        <div className="mobileAccountActions">
          <AccountNavigation />
        </div>
      </nav>
      <Link className="siteSearch" href="/search" aria-label="Search" onClick={closeMenu}>
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m16 16 4.5 4.5" />
        </svg>
        <span>Search</span>
      </Link>
      <div className="headActions">
        <AccountNavigation />
      </div>
    </header>
  );
}
