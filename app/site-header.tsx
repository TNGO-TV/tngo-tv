"use client";

import { useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AccountNavigation } from "./account/account-panel";

type SiteHeaderProps = {
  home?: boolean;
};

export function SiteHeader({ home = false }: SiteHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuToggle = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const destination = (hash: string) => `${home ? "" : "/"}#${hash}`;
  const brandsDestination = "/manufacturers";

  return (
      <header className="siteHeader">
        <a className="siteBrand" href={home ? "#top" : "/"} aria-label="TNGO TV home">
          <img src="/tngo-logo.png" alt="TNGO" />
          <span>TV</span>
        </a>
        <button ref={menuToggle} className="mobileNavToggle" type="button" aria-expanded={menuOpen} aria-controls="primary-navigation" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? "Close menu" : "Menu"}</button>
        <nav id="primary-navigation" className={`sitePrimaryNav ${menuOpen ? "isOpen" : ""}`} aria-label="Primary navigation" onClick={(event) => { if ((event.target as HTMLElement).closest("a")) setMenuOpen(false); }} onKeyDown={(event) => { if (event.key === "Escape") { setMenuOpen(false); menuToggle.current?.focus(); } }}>
          <a href="/watch" aria-current={pathname === "/watch" ? "page" : undefined}>Watch</a>
          <details className="academyNav">
            <summary>Academy</summary>
            <div>
              <a href="/academy" aria-current={pathname === "/academy" ? "page" : undefined}>Academy home</a>
              <a href="/academy?subject=firearms-101">Firearms 101</a><a href="/academy?subject=range-days">Range Days</a><a href="/academy?subject=precision-rifle">Precision Rifle</a><a href="/academy?subject=reloading">Reloading</a><a href="/academy?subject=tactical-training">Tactical Training</a>
              <a href="/academy/library">My library</a>
            </div>
          </details>
          <a href={destination("creators")}>Creators</a>
          <a href={brandsDestination} aria-current={pathname.startsWith("/manufacturers") ? "page" : undefined}>Brands</a>
          <a href={destination("shooting-sports")}>Shooting Sports</a>
          <a href={destination("events")}>Events</a>
        </nav>
        <div className="headActions">
          <AccountNavigation />
        </div>
      </header>
  );
}
