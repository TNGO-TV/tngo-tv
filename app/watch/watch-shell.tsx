import Link from "next/link";
import type { ReactNode } from "react";
import { SiteHeader } from "../site-header";
import { FrameFooter } from "../frame-footer";
import { TvFocus } from "./tv-focus";

const railLinks = [
  ["/brands#brand-search", "Search", "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm5 11.5L20 20"],
  ["/", "Home", "M4 11 12 4l8 7v9h-5v-6H9v6H4z"],
  ["/watch", "Watch", "M4 6h16v12H4zM10 9.5v5l4-2.5z"],
  ["/watch/short-form", "Stories", "M8 3.5h8v17H8zM11 17.5h2"],
  ["/academy", "Academy", "M3 9.5 12 5l9 4.5-9 4.5zM7 11.5V16c3 2 7 2 10 0v-4.5"],
  ["/brands", "Brands", "M5 20V9l7-5 7 5v11M9 20v-6h6v6"],
  ["/account", "Account", "M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-7 8a7 7 0 0 1 14 0"],
] as const;

/** Television navigation rail (10-foot layout); hidden on phone and laptop. */
function TvRail({ current }: { current: string }) {
  return <nav className="watchTvRail" aria-label="TV navigation">
    <Link className="watchTvBrand" href="/" aria-label="TNGO TV home" data-tv-focus=""><img src="/branding/tngo-white.png" alt="TNGO" /></Link>
    {railLinks.map(([href, label, path]) => <Link key={label} href={href} aria-label={label} aria-current={href === current ? "page" : undefined} data-tv-focus="">
      <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>
    </Link>)}
  </nav>;
}

export function WatchShell({ children, tv = false, current = "/watch" }: { children: ReactNode; tv?: boolean; current?: string }) {
  return <div id="watch-root" className={`framePage watchShell${tv ? " watchTv" : ""}`}>
    <SiteHeader />
    <TvRail current={current} />
    {children}
    <FrameFooter />
    <TvFocus rootId="watch-root" />
  </div>;
}
