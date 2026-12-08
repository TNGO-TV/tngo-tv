"use client";

import type { ReactNode } from "react";
import { useViewport } from "./device-hint";
import { usePathname } from "next/navigation";
import { pageFrameForPath } from "./figma-page-registry";

import { exactRoutes } from "./figma-layouts/exact-routes";
import { SiteHeader } from "./site-header";

// The invitation and welcome screens draw their own layout under the site header.
const ownLayoutRoutes = new Set(["/invite", "/invite/accept", "/welcome", "/account/community"]);
// Areas rebuilt on the shared design kit (app/ui/kit.css) draw their own page layout.
const kitAreas = [
  "/academy",
  "/instructors/",
  "/account",
  "/watch",
  "/brands/",
  "/creators/",
  "/businesses/",
  "/brand-studio",
  "/channel-studio",
  "/course-studio",
  "/activate",
  "/brand-access",
  "/channel-access",
  "/install",
  "/shooting-sports",
  "/viewers/",
  "/tv",
  "/sign-up",
  "/sign-in",
];

/** Every page except Operations Studio gets the one site header, rendered here and nowhere else. */
export function FigmaPageFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // Operations Studio supplies its own StudioNavigation shell and must never render public chrome.
  if (pathname === "/studio" || pathname?.startsWith("/studio/")) return children;
  return (
    <>
      <SiteHeader />
      <RouteSurface pathname={pathname}>{children}</RouteSurface>
    </>
  );
}

/** Apply the responsive Foundations surface around the existing route and its controls. */
function RouteSurface({ pathname, children }: { pathname: string; children: ReactNode }) {
  const frame = pageFrameForPath(pathname);
  // Social supplies its own Foundations layout and responsive navigation.
  // The generic page form rules otherwise override its 20px gutter and 36px buttons.
  if (pathname === "/social" || pathname?.startsWith("/social/")) return children;
  if (ownLayoutRoutes.has(pathname?.replace(/\/+$/, "") ?? "")) return children;
  if (
    kitAreas.some(
      (area) => pathname === area || pathname?.startsWith(area.endsWith("/") ? area : area + "/"),
    )
  )
    return children;
  if (!frame || exactRoutes.has(frame.route) || exactRoutes.has(pathname ?? "")) return children;
  return <MappedPageFrame frame={frame}>{children}</MappedPageFrame>;
}

function MappedPageFrame({
  children,
  frame,
}: {
  children: ReactNode;
  frame: NonNullable<ReturnType<typeof pageFrameForPath>>;
}) {
  const viewport = useViewport().width;
  const width = viewport <= 900 ? 390 : viewport >= 1680 ? 1920 : 1440;
  return (
    <div
      className="figmaPageFrame"
      data-frame-route={frame.route}
      data-frame-theme={frame.mode}
      data-figma-node={frame.nodes[width]}
      data-figma-file="OuJqkqHVlyF6IQvoGm5vuC"
    >
      {children}
    </div>
  );
}
