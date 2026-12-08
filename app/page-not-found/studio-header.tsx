"use client";
import { usePathname } from "next/navigation";
import { SiteHeader } from "../site-header";

/** Studio pages skip the site header for their own shell; a missing Studio page still gets it. */
export function NotFoundHeader() {
  const pathname = usePathname() ?? "";
  return pathname === "/studio" || pathname.startsWith("/studio/") ? <SiteHeader /> : null;
}
