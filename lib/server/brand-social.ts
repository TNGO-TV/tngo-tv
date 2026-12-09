import { getD1 } from "../../db";
import type { BrandFeedFlare, BrandStory } from "../domain/social";
import { flareImagePath } from "./brand-flares";
import { getPublicFlaresPage } from "./public-flares";

/**
 * Brand and creator channels post Flares (4:5 pictures) and Stories (9:16 short-form video). Both
 * are social content, so they appear in Social, never in Watch. Only live posts from verified,
 * active channels are listed, and only at TNGO's exact 4:5 Flare size.
 */
export async function listBrandFeedFlares(
  options: { before?: string; beforeId?: string } = {},
): Promise<BrandFeedFlare[]> {
  const before = options.before ?? "",
    beforeId = options.beforeId ?? "";
  const rows = await getD1()
    .prepare(
      `SELECT f.id,f.body,f.created_at AS createdAt,f.image_alt AS alt,c.slug,c.name,c.channel_type AS kind
    FROM brand_flares f JOIN channels c ON c.id=f.channel_id AND c.organization_id=f.organization_id
    WHERE c.organization_id='org_tngo' AND c.verification_status='verified' AND c.publishing_status='active'
      AND c.channel_type IN ('manufacturer','creator') AND f.status='live'
      AND f.image_width * 5 = f.image_height * 4 AND f.image_width > 0
      AND (?='' OR f.created_at<? OR (f.created_at=? AND f.id<?))
    ORDER BY f.created_at DESC,f.id DESC LIMIT 24`,
    )
    .bind(before, before, before, beforeId)
    .all<{
      id: string;
      body: string;
      alt: string | null;
      slug: string;
      name: string;
      kind: string;
      createdAt: string;
    }>();
  return (rows.results ?? []).map((row) => {
    const channelHref = `/${row.kind === "creator" ? "creators" : "brands"}/${encodeURIComponent(row.slug)}`;
    return {
      id: row.id,
      source: "brand",
      created_at: row.createdAt,
      caption: row.body,
      channel: {
        slug: row.slug,
        name: row.name,
        type: row.kind === "creator" ? "creator" : "brand",
        href: channelHref,
      },
      image: {
        src: `${flareImagePath(row.slug, row.id)}?v=${encodeURIComponent(row.createdAt)}`,
        alt: row.alt ?? "",
      },
      href: `${channelHref}#flare-${encodeURIComponent(row.id)}`,
    };
  });
}

/** Newest first across member and channel Flares; ties fall back to the id, as each query orders. */
export function mergeFeed<T extends { created_at: string; id: string }>(
  members: T[],
  brands: T[],
  limit = 24,
) {
  return [...members, ...brands]
    .sort((a, b) =>
      a.created_at < b.created_at
        ? 1
        : a.created_at > b.created_at
          ? -1
          : a.id < b.id
            ? 1
            : a.id > b.id
              ? -1
              : 0,
    )
    .slice(0, limit);
}

/** Official short-form clips from verified channels, shown in Social's Stories row. */
export async function listBrandStories(): Promise<BrandStory[]> {
  const { items } = await getPublicFlaresPage(null, null);
  return items
    .filter((film) => film.shortForm && film.thumbnailPath)
    .map((film) => ({
      id: film.id,
      name: film.channelName,
      caption: film.title,
      poster: film.thumbnailPath!,
      href: `/watch/films/${encodeURIComponent(film.id)}`,
    }));
}
