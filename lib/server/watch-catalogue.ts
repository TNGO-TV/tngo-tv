import { getD1 } from "../../db";
import { listPublicWatchFilms } from "./public-watch-film";
import { listPublicCreatorWatchFilms } from "./public-creator-film";
import { getPublicFlaresPage } from "./public-flares";
import type { WatchTile } from "../../app/watch/watch-ui";

/** Each video source retains its existing approval, rights and signed-playback checks. */
export async function watchCatalogue(channelSlug: string | null) {
  const slug = channelSlug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(channelSlug) && channelSlug.length <= 100 ? channelSlug : null;
  const results = await Promise.allSettled([
    listPublicWatchFilms({ channelSlug: slug }), listPublicCreatorWatchFilms(slug),
    getPublicFlaresPage(slug, null), watchFlares(slug),
  ]);
  return {
    films: [...(results[0].status === "fulfilled" ? results[0].value : []), ...(results[1].status === "fulfilled" ? results[1].value : [])],
    stories: results[2].status === "fulfilled" ? results[2].value.items : [],
    flares: results[3].status === "fulfilled" ? results[3].value : [],
    failed: results.some(result => result.status === "rejected"),
  };
}

async function watchFlares(slug: string | null): Promise<WatchTile[]> {
  const rows = await getD1().prepare(`SELECT f.id,f.body,f.created_at AS createdAt,f.image_alt AS alt,c.slug,c.name,c.channel_type AS kind
    FROM brand_flares f JOIN channels c ON c.id=f.channel_id AND c.organization_id=f.organization_id
    WHERE c.organization_id='org_tngo' AND c.verification_status='verified' AND c.publishing_status='active'
      AND c.channel_type IN ('manufacturer','creator') AND f.status='live'
      AND f.image_width * 5 = f.image_height * 4 AND f.image_width > 0
      ${slug ? "AND c.slug=?" : ""} ORDER BY f.created_at DESC,f.id DESC LIMIT 24`)
    .bind(...(slug ? [slug] : [])).all<{ id: string; body: string; alt: string; slug: string; name: string; kind: string; createdAt: string }>();
  return rows.results.map(row => ({ id: row.id, title: row.body || row.alt, channelName: row.name, kind: "flare",
    href: `/${row.kind === "creator" ? "creators" : "brands"}/${encodeURIComponent(row.slug)}#flare-${encodeURIComponent(row.id)}`,
    responsive: true, image: `/api/v1/channels/${encodeURIComponent(row.slug)}/flares/${encodeURIComponent(row.id)}/image?v=${encodeURIComponent(row.createdAt)}` }));
}
