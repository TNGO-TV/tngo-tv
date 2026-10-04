"use client";

import { useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AccountNavigation } from "./account/account-panel";

type SiteHeaderProps = {
  home?: boolean;
  eventsAvailable?: boolean;
};

export function SiteHeader({ home = false, eventsAvailable = false }: SiteHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuToggle = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const destination = (hash: string) => `${home ? "" : "/"}#${hash}`;
  const brandsDestination = "/brands";

  return (
      <header className="siteHeader">
        <a className="siteBrand" href={home ? "#top" : "/"} aria-label="TNGO TV home">
          <img src="/tngo-logo.png" alt="TNGO" />
          <span>TV</span>
        </a>
        <button ref={menuToggle} className="mobileNavToggle" type="button" aria-expanded={menuOpen} aria-controls="primary-navigation" onClick={() => setMenuOpen(!menuOpen)} aria-label={menuOpen ? "Close menu" : "Menu"}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">{menuOpen ? <path d="m6 6 12 12M6 18 18 6" /> : <path d="M4 6h16M4 12h16M4 18h16" />}</svg></button>
        <nav id="primary-navigation" className={`sitePrimaryNav ${menuOpen ? "isOpen" : ""}`} aria-label="Primary navigation" onClick={(event) => { if ((event.target as HTMLElement).closest("a")) setMenuOpen(false); }} onKeyDown={(event) => { if (event.key === "Escape") { setMenuOpen(false); menuToggle.current?.focus(); } }}>
          <a href="/watch" aria-current={pathname.startsWith("/watch") ? "page" : undefined}>Watch</a>
          <a href="/academy" aria-current={pathname.startsWith("/academy") ? "page" : undefined}>Academy</a>
          <a href="/creators" aria-current={pathname === "/creators" ? "page" : undefined}>Creators</a>
          <a href={brandsDestination} aria-current={pathname === "/brands" || pathname.startsWith("/brands/") || pathname.startsWith("/manufacturers") ? "page" : undefined}>Brands</a>
          <a href="/shooting-sports" aria-current={pathname === "/shooting-sports" ? "page" : undefined}>Shooting Sports</a>
          {eventsAvailable && <a href={destination("events")}>Events</a>}
        </nav>
        <div className="headActions">
          <AccountNavigation />
        </div>
      </header>
  );
}
