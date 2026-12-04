/* eslint-disable @next/next/no-html-link-for-pages -- Full document navigation preserves unsaved-draft unload protection across the existing Studio routes. */
"use client";

import { usePathname } from "next/navigation";
import "./studio-navigation.css";

const areas = [
  { label: "Overview", href: "/studio", paths: [] },
  { label: "Templates", href: "/studio/templates", paths: ["templates"] },
  { label: "Merchandise", href: "/studio/merchandise", paths: ["merchandise"] },
  { label: "Commerce", href: "/studio/commerce", paths: ["commerce"] },
  { label: "Homepage", href: "/studio/homepage", paths: ["homepage"] },
  { label: "News", href: "/studio/news", paths: ["news", "calendar"] },
  { label: "Brands", href: "/studio/brands", paths: ["brands", "enquiries"] },
  { label: "Academy", href: "/studio/academy", paths: ["academy"] },
  { label: "Live events", href: "/studio/broadcasts", paths: ["broadcasts"] },
  { label: "Media", href: "/studio/intake", paths: ["intake", "media-review", "processing"] },
  { label: "Partners", href: "/studio/partners", paths: ["partners"] },
  {
    label: "Access",
    href: "/studio/channel-access",
    paths: ["channel-access", "brand-access", "accounts", "community-verification", "invitations"],
  },
];

const tools: Record<string, Array<{ label: string; href: string }>> = {
  News: [
    { label: "News", href: "/studio/news" },
    { label: "Sporting calendar", href: "/studio/calendar" },
  ],
  Commerce: [
    { label: "Commerce workspace", href: "/studio/commerce" },
    { label: "Advertising", href: "/studio/advertising" },
    { label: "Settlements", href: "/studio/settlements" },
    { label: "Enquiries", href: "/studio/enquiries" },
  ],
  Brands: [
    { label: "Brand workspaces", href: "/studio/brands" },
    { label: "Brand enquiries", href: "/studio/enquiries" },
  ],
  Academy: [{ label: "Academy workspace", href: "/studio/academy" }],
  Media: [
    { label: "Upload media", href: "/studio/intake" },
    { label: "Review & release", href: "/studio/media-review" },
    { label: "Processing health", href: "/studio/processing" },
  ],
  Access: [
    { label: "Invitations", href: "/studio/invitations" },
    { label: "Channel permissions", href: "/studio/channel-access" },
    { label: "Brand access", href: "/studio/brand-access" },
    { label: "Accounts", href: "/studio/accounts" },
    { label: "Member verification", href: "/studio/community-verification" },
  ],
};

export function StudioNavigation({ inTemplates = false }: { inTemplates?: boolean } = {}) {
  const pathname = usePathname() ?? "/studio";
  if (pathname === "/studio/templates" && !inTemplates) return null;
  const segment = pathname.split("/")[2];
  const active = areas.find((area) => area.paths.includes(segment)) ?? areas[0];
  return (
    <header className="operationsNavigation">
      <div className="operationsIdentity">
        <a href="/studio" className="operationsBrand">
          <img src="/branding/tngo-white.png" alt="TNGO" />
          <span>Operations Studio</span>
        </a>
        <a href="/">View website ↗</a>
      </div>
      <nav className="operationsTabs" aria-label="Operations Studio areas">
        {areas.map((area) => (
          <a
            key={area.label}
            href={area.href}
            aria-current={active.label === area.label ? "page" : undefined}
          >
            {area.label}
          </a>
        ))}
      </nav>
      {tools[active.label] && (
        <nav className="operationsTools" aria-label={`${active.label} tools`}>
          {tools[active.label].map((tool) => (
            <a
              key={tool.href}
              href={tool.href}
              aria-current={
                pathname === tool.href || pathname.startsWith(`${tool.href}/`) ? "page" : undefined
              }
            >
              {tool.label}
            </a>
          ))}
        </nav>
      )}
    </header>
  );
}
