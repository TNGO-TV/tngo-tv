"use client";

import { lazy, Suspense, type ReactNode } from "react";
import { useViewport } from "./device-hint";
import { usePathname } from "next/navigation";
import { pageFrameForPath } from "./figma-page-registry";

import { exactRoutes } from "./figma-layouts/exact-routes";

// The invitation and welcome screens draw their own top bar and layout.
const ownLayoutRoutes = new Set(["/invite", "/invite/accept", "/welcome"]);

// Pages that supply a header do not need the generic header's account modules.
const SiteHeader = lazy(() =>
  import("./site-header").then((module) => ({ default: module.SiteHeader })),
);

/** Apply the responsive Foundations surface around the existing route and its controls. */
export function FigmaPageFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // Operations Studio supplies its own StudioNavigation shell and must never render public chrome.
  if (pathname === "/studio" || pathname?.startsWith("/studio/")) return children;
  const frame = pageFrameForPath(pathname);
  // Social supplies its own Foundations layout and responsive navigation.
  // The generic page form rules otherwise override its 20px gutter and 36px buttons.
  if (pathname === "/social" || pathname?.startsWith("/social/")) return children;
  if (ownLayoutRoutes.has(pathname?.replace(/\/+$/, "") ?? "")) return children;
  if (!frame || exactRoutes.has(frame.route) || exactRoutes.has(pathname ?? "")) return children;
  return (
    <MappedPageFrame frame={frame} pathname={pathname}>
      {children}
    </MappedPageFrame>
  );
}

/** A view of an exact-frame route that the frame does not draw (e.g. the instructor
 * application after /academy/teach's account step) keeps that route's mapped page frame. */
export function RoutePageFrame({ route, children }: { route: string; children: ReactNode }) {
  const pathname = usePathname();
  const frame = pageFrameForPath(route);
  if (!frame) return children;
  return (
    <MappedPageFrame frame={frame} pathname={pathname ?? route}>
      {children}
    </MappedPageFrame>
  );
}

function MappedPageFrame({
  children,
  frame,
  pathname,
}: {
  children: ReactNode;
  frame: NonNullable<ReturnType<typeof pageFrameForPath>>;
  pathname: string;
}) {
  const viewport = useViewport().width;
  const width = viewport <= 900 ? 390 : viewport >= 1680 ? 1920 : 1440;
  const suppliedHeader =
    frame.route.startsWith("/academy") ||
    [
      "/brand-channel-guide",
      "/brands/[slug]/library",
      "/creators/onboarding",
      "/enquire",
      "/invite",
      "/invite/accept",
      "/news/[slug]",

      "/watch/films/[itemId]",
      "/watch/short-form",
      "/account/billing",
      "/account/community",
      "/account/templates",
    ].includes(frame.route);
  const suppliedBottom = [
    "/brands/[slug]/library",
    "/creators/onboarding",
    "/invite",
    "/invite/accept",
    "/news/[slug]",

    "/watch/films/[itemId]",
    "/watch/short-form",
  ].includes(frame.route);
  return (
    <div
      className="figmaPageFrame"
      data-frame-route={frame.route}
      data-frame-theme={frame.mode}
      data-figma-node={frame.nodes[width]}
      data-figma-file="OuJqkqHVlyF6IQvoGm5vuC"
    >
      {!suppliedHeader && (
        <Suspense fallback={null}>
          <SiteHeader foundations />
        </Suspense>
      )}
      {children}
      {!suppliedBottom && (
        <nav className="figmaBottomBar" aria-label="Phone navigation">
          {[
            ["/", "Home"],
            ["/watch", "Watch"],
            ["/brands", "Brands"],
            ["/academy", "Academy"],
            ["/news", "News"],
            ["/account", "Account"],
          ].map(([href, label]) => (
            <a
              key={href}
              href={href}
              aria-current={
                (href === "/" ? pathname === href : pathname.startsWith(href)) ? "page" : undefined
              }
            >
              <span
                aria-hidden="true"
                style={{ maskImage: `url(/branding/foundations/${label.toLowerCase()}.png)` }}
              />
              {label}
            </a>
          ))}
        </nav>
      )}
    </div>
  );
}
