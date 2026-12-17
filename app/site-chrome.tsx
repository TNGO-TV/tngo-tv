"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { SiteHeader } from "./site-header";

/** Every page except Operations Studio gets the one site header, rendered here and nowhere else.
 * Operations Studio supplies its own StudioNavigation shell. */
export function SiteChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/studio" || pathname?.startsWith("/studio/"))
    return (
      <>
        <span id="tngo-main-content" tabIndex={-1} />
        {children}
      </>
    );
  return (
    <>
      <SiteHeader />
      <span id="tngo-main-content" tabIndex={-1} />
      {children}
    </>
  );
}
