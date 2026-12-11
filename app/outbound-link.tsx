"use client";

import {
  createContext,
  useContext,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  outboundDestination,
  isProductionReferralOrigin,
  productionOrigin,
  type ReferralPlacement,
} from "../lib/domain/outbound-link";

const SiteOrigin = createContext(productionOrigin);
export const useSiteOrigin = () => useContext(SiteOrigin);
export function ReferralOrigin({ origin, children }: { origin: string; children: ReactNode }) {
  return <SiteOrigin.Provider value={origin}>{children}</SiteOrigin.Provider>;
}

export type OutboundLinkProps = ComponentProps<"a"> & ReferralPlacement;

/** Render the final href in HTML. Navigation never waits for analytics. */
export function OutboundLink({
  href,
  section,
  linkType,
  entityId,
  entityName,
  paidPlacement,
  privateDestination,
  onClick,
  onAuxClick,
  ...anchor
}: OutboundLinkProps) {
  const origin = useSiteOrigin();
  const destination =
    href &&
    outboundDestination(
      href,
      { section, linkType, entityId, entityName, privateDestination },
      origin,
    );
  if (!destination) return <a {...anchor} href={href} onClick={onClick} onAuxClick={onAuxClick} />;
  const { href: attributedHref, ...click } = destination;
  function record(event: MouseEvent<HTMLAnchorElement>) {
    if (
      !event.nativeEvent.isTrusted ||
      event.defaultPrevented ||
      !isProductionReferralOrigin(location.origin)
    )
      return;
    const body = JSON.stringify({
      ...click,
      id: crypto.randomUUID(),
      source_path: location.pathname,
    });
    try {
      if (
        navigator.sendBeacon?.(
          "/api/v1/analytics/outbound",
          new Blob([body], { type: "application/json" }),
        )
      )
        return;
    } catch {
      /* Some browsers decline beacons during navigation. */
    }
    void fetch("/api/v1/analytics/outbound", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => undefined);
  }
  return (
    <a
      {...anchor}
      target="_blank"
      rel={paidPlacement ? "noopener sponsored" : "noopener"}
      referrerPolicy="origin"
      href={attributedHref}
      onClick={(event) => {
        onClick?.(event);
        if (event.button === 0) record(event);
      }}
      onAuxClick={(event) => {
        onAuxClick?.(event);
        if (event.button === 1) record(event);
      }}
    />
  );
}
