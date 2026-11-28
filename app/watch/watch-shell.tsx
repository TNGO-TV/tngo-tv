import Link from "next/link";
import type { ReactNode } from "react";
import { TvFocus } from "./tv-focus";

const links = [
  ["/", "Home", "M4 11 12 4l8 7v9h-5v-6H9v6H4z"],
  ["/watch", "Watch", "M4 6h16v12H4zM10 9.5v5l4-2.5z"],
  ["/brands", "Brands", "M5 20V9l7-5 7 5v11M9 20v-6h6v6"],
  ["/academy", "Academy", "M3 9.5 12 5l9 4.5-9 4.5zM7 11.5V16c3 2 7 2 10 0v-4.5"],
  ["/news", "News", "M4 4h16v16H4zM8 8h8M8 12h8M8 16h5"],
  ["/account", "Account", "M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-7 8a7 7 0 0 1 14 0"],
] as const;

/** Foundations geometry scoped to Watch; existing local brand and navigation assets. */
export function WatchShell({
  children,
  tv = false,
}: {
  children: ReactNode;
  tv?: boolean;
  current?: string;
}) {
  return (
    <div id="watch-root" className={`wx${tv ? " wxTv" : ""}`}>
      <link rel="preconnect" href="https://image.mux.com" />
      <header className="wxHeader">
        <Link
          prefetch={false}
          className="wxLogo siteBrand"
          href="/"
          aria-label="TNGO TV home"
          data-tv-focus=""
        >
          <picture>
            <source media="(max-width: 767px)" srcSet="/branding/tngo-icon.png" />
            <source
              type="image/webp"
              srcSet="/branding/tngo-white-160.webp 160w, /branding/tngo-white-380.webp 380w"
              sizes="80px"
            />
            <img
              src="/branding/tngo-white.png"
              srcSet="/branding/tngo-white.png 1x"
              alt="TNGO"
              width={80}
              height={60}
            />
          </picture>
        </Link>
        <nav className="wxNavigation" aria-label="Primary navigation">
          {links.slice(0, 5).map(([href, label]) => (
            <Link
              key={href}
              href={href}
              prefetch={false}
              aria-current={href === "/watch" ? "page" : undefined}
              data-tv-focus=""
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="wxHeaderActions">
          <Link
            prefetch={false}
            href="/search"
            className="wxSearch"
            aria-label="Search"
            data-tv-focus=""
          >
            <svg
              viewBox="0 0 24 24"
              width="24"
              height="24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              aria-hidden="true"
            >
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m16 16 4.5 4.5" />
            </svg>
          </Link>
          <Link prefetch={false} className="wxButton wxSignIn" href="/sign-in" data-tv-focus="">
            Sign in
          </Link>
          <Link prefetch={false} className="wxButton wxJoin" href="/sign-up" data-tv-focus="">
            Join TNGO
          </Link>
        </div>
      </header>
      {children}
      <nav className="wxBottom" aria-label="Phone navigation">
        {links.map(([href, label, path]) => (
          <Link
            key={href}
            href={href}
            prefetch={false}
            aria-current={href === "/watch" ? "page" : undefined}
            data-tv-focus=""
          >
            <svg
              viewBox="0 0 24 24"
              width="24"
              height="24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d={path} />
            </svg>
            {label}
          </Link>
        ))}
      </nav>
      <TvFocus rootId="watch-root" />
    </div>
  );
}
