import { getVerifiedBrandChannel } from "./founding-brand-channels";
import { getPublishedBrandProfile } from "./brand-public-profiles";
import {
  externalUrl,
  isMapsSearch,
  linkTypes,
  outboundDestination,
  type LinkType,
} from "../domain/outbound-link";
import { eventDirections } from "../domain/calendar";
import { NEWS_SERIES } from "../domain/news";

type Click = {
  id: string;
  link_type: LinkType;
  entity_id: string;
  entity_name: string;
  destination_url: string;
  source_path: string;
};
const hostId = (url: URL) => url.hostname.toLowerCase().replace(/^www\./, "");

// A tour may share a directory host with other organizers. Keep its official profile path.
function organizerKey(website: string, name: string) {
  const url = website && externalUrl(website);
  if (!url) return name ? "organizer:" + name.toLowerCase() : null;
  return hostId(url) + url.pathname.replace(/\/+$/, "") + url.search;
}

export function parseOutboundClick(value: unknown, source: string, origin?: string): Click | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  const text = (field: string, max: number) =>
    typeof input[field] === "string" &&
    (input[field] as string).length <= max &&
    (input[field] as string).trim() &&
    !/[\u0000-\u001f\u007f]/.test(input[field] as string);
  if (
    !text("id", 36) ||
    !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(String(input.id)) ||
    !linkTypes.includes(input.link_type as LinkType) ||
    !text("entity_id", 254) ||
    !text("entity_name", 254) ||
    !text("destination_url", 4096) ||
    !text("source_path", 1024) ||
    input.source_path !== source ||
    !source.startsWith("/") ||
    /[?#\\]/.test(source)
  )
    return null;
  const url = externalUrl(String(input.destination_url), origin);
  if (!url || (input.link_type === "google_maps") !== isMapsSearch(url)) return null;
  return {
    id: String(input.id),
    link_type: input.link_type as LinkType,
    entity_id: String(input.entity_id),
    entity_name: String(input.entity_name),
    destination_url: url.href,
    source_path: source,
  };
}

/** Resolve catalog identities against D1 and never accept a client-supplied timestamp or total. */
export async function recordOutboundClick(db: D1Database, click: Click) {
  const url = new URL(click.destination_url);
  let name = click.entity_name;
  let entityId = click.entity_id;
  let organizerId: string | null = null;
  let organizerName: string | null = null;
  const organizerLink = click.link_type === "org_website" && entityId.startsWith("event:");

  if (
    organizerLink ||
    click.link_type === "event_registration" ||
    (click.link_type === "google_maps" && click.entity_id !== hostId(url))
  ) {
    const event = await db
      .prepare(
        "SELECT name,location,venue_name AS venueName,registration_url AS registrationUrl,organizer_url AS organizerUrl,organizer_name AS organizerName FROM events WHERE published=1 AND id=?",
      )
      .bind(organizerLink ? entityId.slice(6) : entityId)
      .first<{
        name: string;
        location: string;
        venueName: string;
        registrationUrl: string;
        organizerUrl: string;
        organizerName: string;
      }>();
    if (
      !event ||
      !["/", "/calendar", "/calendar/" + (organizerLink ? entityId.slice(6) : entityId)].includes(
        click.source_path.replace(/\/$/, "") || "/",
      )
    )
      return false;
    const campaign = click.source_path === "/" ? "homepage" : "event_calendar";
    const expected =
      click.link_type === "google_maps"
        ? eventDirections(event)
        : outboundDestination(organizerLink ? event.organizerUrl : event.registrationUrl, {
            section: campaign,
          })?.destination_url;
    if (!expected || new URL(expected).href !== url.href) return false;
    name = event.name;
    organizerId = organizerKey(event.organizerUrl, event.organizerName);
    organizerName = event.organizerName || organizerId;
    if (organizerLink && organizerId) {
      name = organizerName || organizerId;
      entityId = organizerId;
    }
  } else if (click.entity_id.startsWith("channel:")) {
    const slug = entityId.slice(8);
    const type =
      click.link_type === "brand_website"
        ? "manufacturer"
        : click.source_path.startsWith("/creators/")
          ? "creator"
          : "business";
    const area =
      type === "manufacturer" ? "brands" : type === "creator" ? "creators" : "businesses";
    if (click.source_path.replace(/\/$/, "") !== "/" + area + "/" + slug) return false;
    const channel =
      type === "manufacturer"
        ? await getVerifiedBrandChannel(slug)
        : await getPublishedBrandProfile(slug, type);
    if (!channel) return false;
    const destinations = [
      channel.websiteUrl,
      channel.contact.officialUrl,
      ...(channel.socialLinks?.map((link) => link.profileUrl) ?? []),
      ...(channel.shopLinks?.map((link) => link.href) ?? []),
    ];
    if (type === "business") {
      const links = await db
        .prepare(
          "SELECT profile_url FROM channel_social_links WHERE organization_id='org_tngo' AND channel_id=? AND visibility='public'",
        )
        .bind(channel.id)
        .all<{ profile_url: string }>();
      destinations.push(...links.results.map((link) => link.profile_url));
    }
    const placement = { section: type === "manufacturer" ? "brand_page" : "partner_directory" };
    if (
      !destinations.some(
        (href) =>
          href && outboundDestination(href, placement)?.destination_url === click.destination_url,
      )
    )
      return false;
    name = channel.name;
    entityId = channel.id;
  } else if (click.entity_id !== hostId(url) || click.link_type === "brand_website") return false;
  await db
    .prepare(
      "INSERT INTO outbound_clicks(id,link_type,entity_id,entity_name,destination_url,source_path,organizer_id,organizer_name) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
    )
    .bind(
      click.id,
      click.link_type,
      entityId,
      name,
      click.destination_url,
      click.source_path,
      organizerId,
      organizerName,
    )
    .run();
  return true;
}

export type ReferralCount = {
  entity_id: string;
  entity_name: string;
  category: string;
  website_clicks: number;
  registration_clicks: number;
  directions_clicks: number;
  total_clicks: number;
};

export async function referralCounts(db: D1Database) {
  const [channels, sites, counts] = await Promise.all([
    db
      .prepare(
        `SELECT c.id,c.name,c.channel_type,
      CASE WHEN json_valid(p.published_json) THEN json_extract(p.published_json,'$.draft.websiteUrl') END AS website
      FROM channels c LEFT JOIN channel_public_profiles p ON p.channel_id=c.id AND p.organization_id=c.organization_id AND p.status='published'
      WHERE c.organization_id='org_tngo' AND c.channel_type IN ('manufacturer','business','creator') AND c.publishing_status='active'`,
      )
      .all<{ id: string; name: string; channel_type: string; website: string | null }>(),
    db
      .prepare(
        `SELECT organizer_name AS name, organizer_url AS url, 1 AS calendar FROM events WHERE published=1 AND (organizer_url!='' OR organizer_name!='')
      UNION SELECT partner_name,destination_url,0 FROM partner_messages WHERE status IN ('scheduled','active') AND deleted_at IS NULL
      UNION SELECT advertiser_name,destination_url,0 FROM preroll_spots WHERE status='active'
      UNION SELECT '',destination,0 FROM academy_banners WHERE status='active'`,
      )
      .all<{ name: string; url: string; calendar?: number }>(),
    db
      .prepare(
        `SELECT COALESCE(organizer_id,entity_id) AS entity_id, MAX(COALESCE(organizer_name,entity_name)) AS name,
      CASE WHEN organizer_id IS NOT NULL THEN 'Organization' WHEN link_type='brand_website' THEN 'Brand' WHEN link_type IN ('event_registration','google_maps') THEN 'Event' ELSE 'Organization' END AS category,
      link_type, COUNT(*) AS clicks FROM outbound_clicks GROUP BY COALESCE(organizer_id,entity_id),category,link_type`,
      )
      .all<{
        entity_id: string;
        name: string;
        category: string;
        link_type: LinkType;
        clicks: number;
      }>(),
  ]);
  const rows = new Map<string, ReferralCount>();
  function row(id: string, name: string, category: string) {
    const key = category + ":" + id;
    const existing = rows.get(key);
    if (existing) return existing;
    const result = {
      entity_id: id,
      entity_name: name,
      category,
      website_clicks: 0,
      registration_clicks: 0,
      directions_clicks: 0,
      total_clicks: 0,
    };
    rows.set(key, result);
    return result;
  }
  const channelSites = new Map<string, ReferralCount | null>();
  for (const channel of channels.results) {
    const entry = row(
      channel.id,
      channel.name,
      channel.channel_type === "manufacturer" ? "Brand" : "Organization",
    );
    const site = channel.website && organizerKey(channel.website, "");
    if (site) channelSites.set(site, channelSites.has(site) ? null : entry);
  }
  for (const site of [
    ...sites.results,
    ...NEWS_SERIES.flatMap((s) => (s.sponsor ? [s.sponsor] : [])),
  ]) {
    const url = site.url && externalUrl(site.url);
    const identity =
      "calendar" in site && site.calendar ? organizerKey(site.url, site.name) : url && hostId(url);
    if (identity && !channelSites.get(identity))
      row(identity, site.name || identity, "Organization");
  }
  for (const count of counts.results) {
    const item =
      (count.category === "Organization" && channelSites.get(count.entity_id)) ||
      row(count.entity_id, count.name, count.category);
    const column =
      count.link_type === "google_maps"
        ? "directions_clicks"
        : count.link_type === "event_registration"
          ? "registration_clicks"
          : "website_clicks";
    item[column] += count.clicks;
    item.total_clicks += count.clicks;
  }
  return [...rows.values()].sort(
    (a, b) => b.total_clicks - a.total_clicks || a.entity_name.localeCompare(b.entity_name),
  );
}
