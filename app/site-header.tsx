"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import Link from "./figma-layouts/visitor-navigation";
import { HeaderAccount, headerSignInHref, useHeaderWorkspaces } from "./account/account-panel";
import { hasCustomerSession, subscribeCustomerSession } from "../lib/client/customer-session";
import "./site-header.css";

/** The one TNGO site header. The root page frame renders it once for every page except Studio. */
export const SITE_NAVIGATION = [
  { label: "Home", href: "/" },
  { label: "Watch", href: "/watch" },
  { label: "Brands", href: "/brands" },
  { label: "Academy", href: "/academy" },
  { label: "Creators", href: "/creators" },
  { label: "Social", href: "/social" },
  { label: "News", href: "/news" },
  { label: "Advertise", href: "/advertise" },
  { label: "Contact", href: "/enquire" },
] as const;

export function currentSection(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href + "/");
}

export function SiteHeader() {
  const pathname = usePathname() ?? "/";
  // The phone menu belongs to the page it was opened on, so a new page starts with it closed.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const menuOpen = openOn === pathname;
  const setMenuOpen = (open: boolean) => setOpenOn(open ? pathname : null);
  const toggle = useRef<HTMLButtonElement>(null);
  const signedIn = useSyncExternalStore(subscribeCustomerSession, hasCustomerSession, () => false);
  const workspaces = useHeaderWorkspaces(signedIn);
  return (
    <header
      className="tngoHeader"
      data-menu-open={menuOpen ? "true" : undefined}
      onKeyDown={(event) => {
        if (event.key === "Escape" && menuOpen) {
          setMenuOpen(false);
          toggle.current?.focus();
        }
      }}
    >
      <div className="tngoHeaderInner">
        <Link prefetch={false} href="/" aria-label="TNGO TV home" className="tngoHeaderBrand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/branding/tngo-white-380.webp"
            srcSet="/branding/tngo-white-160.webp 160w, /branding/tngo-white-380.webp 380w"
            sizes="96px"
            alt="TNGO"
            width={96}
            height={38}
          />
          <span aria-hidden="true">TV</span>
        </Link>

        <nav className="tngoHeaderNav" aria-label="Primary">
          {SITE_NAVIGATION.map((item) => (
            <Link
              key={item.href}
              prefetch={false}
              href={item.href}
              aria-current={currentSection(pathname, item.href) ? "page" : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="tngoHeaderActions">
          <Link prefetch={false} href="/search" aria-label="Search TNGO" className="tngoHeaderIcon">
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m16 16 4.5 4.5" />
            </svg>
          </Link>
          <HeaderAccount />
          <button
            ref={toggle}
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
        aria-label="Menu"
        hidden={!menuOpen}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a")) setMenuOpen(false);
        }}
      >
        {SITE_NAVIGATION.map((item) => (
          <Link
            key={item.href}
            prefetch={false}
            href={item.href}
            aria-current={currentSection(pathname, item.href) ? "page" : undefined}
          >
            {item.label}
          </Link>
        ))}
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
          <a className="tngoHeaderMenuSignIn" href={headerSignInHref(pathname)}>
            Sign in
          </a>
        )}
      </nav>
    </header>
  );
}
