"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { pageFrameForPath } from "./figma-page-registry";
import { SiteHeader } from "./site-header";
import { exactRoutes } from "./figma-layouts/exact-routes";

function subscribeViewport(update: () => void) {
  window.addEventListener("resize", update);
  return () => window.removeEventListener("resize", update);
}

function viewportWidth(): 390 | 1440 | 1920 {
  return window.innerWidth <= 900 ? 390 : window.innerWidth >= 1680 ? 1920 : 1440;
}

/** Apply the responsive Foundations surface around the existing route and its controls. */
export function FigmaPageFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const width = useSyncExternalStore(subscribeViewport, viewportWidth, () => 1440 as const);
  const frame = pageFrameForPath(pathname);
  // Social supplies its own Foundations layout and responsive navigation.
  // The generic page form rules otherwise override its 20px gutter and 36px buttons.
  if (pathname === '/social' || pathname?.startsWith('/social/')) return children;
  if (!frame || exactRoutes.has(frame.route) || exactRoutes.has(pathname ?? "")) return children;
  const suppliedHeader = frame.route.startsWith("/academy") || ["/brand-channel-guide", "/brands/[slug]/library", "/creators/onboarding", "/enquire", "/invite", "/invite/accept", "/news/[slug]", "/social/[[...path]]", "/watch/films/[itemId]", "/watch/short-form", "/account/billing", "/account/community", "/account/templates"].includes(frame.route);
  const suppliedBottom = ["/brands/[slug]/library", "/creators/onboarding", "/invite", "/invite/accept", "/news/[slug]", "/social/[[...path]]", "/watch/films/[itemId]", "/watch/short-form"].includes(frame.route);
  return <div className="figmaPageFrame" data-frame-route={frame.route}
    data-frame-theme={frame.mode} data-figma-node={frame.nodes[width]}
    data-figma-file="OuJqkqHVlyF6IQvoGm5vuC">
    {!suppliedHeader && <SiteHeader foundations />}
    {children}
    {!suppliedBottom && <nav className="figmaBottomBar" aria-label="Phone navigation">
      {[["/", "Home"], ["/watch", "Watch"], ["/brands", "Brands"], ["/academy", "Academy"], ["/news", "News"], ["/account", "Account"]].map(([href, label]) =>
        <a key={href} href={href} aria-current={(href === "/" ? pathname === href : pathname.startsWith(href)) ? "page" : undefined}>
          <span aria-hidden="true" style={{ maskImage: `url(/branding/foundations/${label.toLowerCase()}.png)` }} />{label}
        </a>)}
    </nav>}
  </div>;
}
