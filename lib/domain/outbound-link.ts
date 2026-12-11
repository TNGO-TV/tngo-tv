export const productionOrigin = "https://tngo.tv";
export const isProductionReferralOrigin = (origin: string) =>
  [productionOrigin, "https://www.tngo.tv", "https://shop.tngo.tv"].includes(origin);

export const linkTypes = [
  "brand_website",
  "org_website",
  "event_registration",
  "google_maps",
] as const;
export type LinkType = (typeof linkTypes)[number];

export type ReferralPlacement = {
  section?: string;
  linkType?: LinkType;
  entityId?: string;
  entityName?: string;
  paidPlacement?: boolean;
  /** Private document and checkout URLs can contain bearer credentials. */
  privateDestination?: boolean;
};

export function externalUrl(href: string, origin = productionOrigin) {
  try {
    const url = new URL(href, origin);
    if (url.origin !== origin && /^https?:$/.test(url.protocol) && !url.username && !url.password)
      return url;
  } catch {
    /* Invalid destinations are never recorded. */
  }
  return null;
}

export function isMapsSearch(url: URL) {
  return (
    /^(?:(?:www|maps)\.)?google\.(?:com|[a-z]{2}|(?:co|com)\.[a-z]{2})$/i.test(url.hostname) &&
    /^\/maps\/(?:search|dir)(?:\/|$)/.test(url.pathname)
  );
}

export function outboundDestination(
  href: string,
  placement: ReferralPlacement = {},
  origin = productionOrigin,
) {
  const url = externalUrl(href, origin);
  if (!url) return null;
  const maps = isMapsSearch(url);
  const privateUrl =
    placement.privateDestination ||
    [...url.searchParams.keys()].some((key) =>
      /^(?:token|signature|client_secret|access_token|id_token|x-amz-signature|x-goog-signature)$/i.test(
        key,
      ),
    );

  if (placement.section && !maps && !privateUrl) {
    url.searchParams.set("utm_source", "tngo.tv");
    url.searchParams.set("utm_medium", "referral");
    url.searchParams.set("utm_campaign", placement.section);
  }
  return {
    href: url.href,
    link_type: maps ? ("google_maps" as const) : (placement.linkType ?? "org_website"),
    entity_id: placement.entityId ?? url.hostname.toLowerCase().replace(/^www\./, ""),
    entity_name: placement.entityName ?? url.hostname.replace(/^www\./, ""),
    destination_url: privateUrl ? url.origin + "/" : url.href,
  };
}
