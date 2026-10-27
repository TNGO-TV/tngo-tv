"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Native Foundations header; the server supplies configured account navigation. */
export function FoundationsHeader({accountNavigation}:{accountNavigation?:ReactNode}) {
  const pathname=usePathname();
  return <header className="siteHeader foundationsHeader">
    <Link prefetch={false} className="siteBrand" href="/" aria-label="TNGO TV home" data-tv-focus=""><img src="/branding/tngo-white-160.webp" alt="TNGO" width="80" height="60"/></Link>
    <nav aria-label="Primary navigation" className="foundationsMenu">
      {[["/","Home"],["/watch","Watch"],["/brands","Brands"],["/academy","Academy"],["/news","News"]].map(([href,label])=><a href={href} key={href} data-tv-focus="" aria-current={(href==="/"?pathname===href:pathname.startsWith(href))?"page":undefined}>{label}</a>)}
    </nav>
    <div className="foundationsActions"><Link prefetch={false} className="foundationsSearch" href="/brands#brand-search" aria-label="Browse brands" data-tv-focus=""><span className="foundationsIcon" style={{maskImage:"url(/branding/foundations/search.png)"}} aria-hidden="true"/></Link>
    <div className="foundationsAccount">{accountNavigation ?? <><a href="/account">My account</a><a className="join" href="/sign-up">Join TNGO</a></>}</div></div>
  </header>;
}
