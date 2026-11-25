"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

export function EmbedLayout({ children, site }: { children: ReactNode; site: ReactNode }) {
  return usePathname()?.startsWith("/embed/") ? children : site;
}
