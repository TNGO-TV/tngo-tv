"use client";

import { PublicAnchor } from "./figma-layouts/visitor-navigation";
import { PublicImage } from "./editorial/public-image";
import type { ReactNode } from "react";
import Link from "./figma-layouts/visitor-navigation";
import { usePathname } from "next/navigation";

/** Native Foundations header; the server supplies configured account navigation. */
export function FoundationsHeader({ accountNavigation }: { accountNavigation?: ReactNode }) {
  const pathname = usePathname();
  return (
    <header className="siteHeader foundationsHeader">
      <Link
        prefetch={false}
        className="siteBrand"
        href="/"
        aria-label="TNGO TV home"
        data-tv-focus=""
      >
        <PublicImage
          src="/branding/tngo-white-160.webp"
          srcSet="/branding/tngo-white-160.webp 160w, /branding/tngo-white-380.webp 380w"
          sizes="80px"
          alt="TNGO"
          width="80"
          height="60"
        />
      </Link>
      <nav aria-label="Primary navigation" className="foundationsMenu">
        {[
          ["/", "Home"],
          ["/watch", "Watch"],
          ["/brands", "Brands"],
          ["/academy", "Academy"],
          ["/news", "News"],
        ].map(([href, label]) => (
          <PublicAnchor
            href={href}
            key={href}
            data-tv-focus=""
            aria-current={
              (href === "/" ? pathname === href : pathname.startsWith(href)) ? "page" : undefined
            }
          >
            {label}
          </PublicAnchor>
        ))}
      </nav>
      <div className="foundationsActions">
        <Link
          prefetch={false}
          className="foundationsSearch"
          href="/search"
          aria-label="Search"
          data-tv-focus=""
        >
          <span
            className="foundationsIcon"
            style={{ maskImage: "url(/branding/foundations/search.png)" }}
            aria-hidden="true"
          />
        </Link>
        <div className="foundationsAccount">
          {accountNavigation ?? (
            <>
              <PublicAnchor href="/account">My account</PublicAnchor>
              <PublicAnchor className="join" href="/sign-up">
                Join TNGO
              </PublicAnchor>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
