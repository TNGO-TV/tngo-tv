import { logError } from "./log";
import { getD1 } from "../../db";
import { listPublicWatchFilms } from "./public-watch-film";
import { listPublicCreatorWatchFilms } from "./public-creator-film";
import { getPublicFlaresPage } from "./public-flares";
import type { WatchTile } from "../../app/watch/watch-ui";
import { packagedImageSet, staticFlarePath } from "../domain/brand-presentation";

/** Each video source retains its existing approval, rights and signed-playback checks. */
export async function watchCatalogue(
  channelSlug: string | null,
  selection: { tab?: string; page?: number } = {},
) {
  const slug =
    channelSlug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(channelSlug) && channelSlug.length <= 100
      ? channelSlug
      : null;
  const results = await Promise.allSettled([
    listPublicWatchFilms({ channelSlug: slug }),
    listPublicCreatorWatchFilms(slug),
    getPublicFlaresPage(slug, null),
  ]);
  const scopes = ["public.watch.brand-films", "public.watch.creator-films", "public.watch.stories"];
  results.forEach((result, index) => {
    if (result.status !== "rejected") return;
    const error = result.reason;
    const failure = error as { name?: string; status?: number } | null;
    if (
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError(scopes[index], error);
    }
  });
  const films = [
    ...(results[0].status === "fulfilled" ? results[0].value : []),
    ...(results[1].status === "fulfilled" ? results[1].value : []),
  ];
  const stories = results[2].status === "fulfilled" ? results[2].value.items : [];
  const visible = (items: typeof films, tab: string) => {
    const offset =
      selection.tab === tab
        ? (Math.min(4, Math.max(1, Math.floor(selection.page || 1))) - 1) * 12
        : 0;
    return items.filter((item) => item.thumbnailPath).slice(offset, offset + 12).length > 0;
  };
  // Only the first two populated rows are fetched/built during SSR. When both
  // video rows exist, even the Flares query waits for the viewport request.
  const deferFlares = visible(films, "films") && visible(stories, "stories");
  let failed = results.some((result) => result.status === "rejected");
  const flares = deferFlares
    ? []
    : await watchFlares(slug).catch((error) => {
        const failure = error as { name?: string; status?: number } | null;
        if (
          failure?.name !== "AbortError" &&
          !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
        ) {
          logError("public.watch.flares", error);
        }

        failed = true;
        return [];
      });
  return {
    films,
    stories,
    flares,
    deferFlares,
    failed,
    channelSlug: slug,
  };
}

export async function watchFlares(slug: string | null): Promise<WatchTile[]> {
  const rows = await getD1()
    .prepare(
      `SELECT f.id,f.body,f.created_at AS createdAt,f.image_alt AS alt,f.image_key AS imageKey,c.slug,c.name,c.channel_type AS kind
    FROM brand_flares f JOIN channels c ON c.id=f.channel_id AND c.organization_id=f.organization_id
    WHERE c.organization_id='org_tngo' AND c.verification_status='verified' AND c.publishing_status='active'
      AND c.channel_type IN ('manufacturer','creator') AND f.status='live'
      AND f.image_width * 5 = f.image_height * 4 AND f.image_width > 0
      ${slug ? "AND c.slug=?" : ""} ORDER BY f.created_at DESC,f.id DESC LIMIT 24`,
    )
    .bind(...(slug ? [slug] : []))
    .all<{
      id: string;
      body: string;
      alt: string;
      slug: string;
      name: string;
      kind: string;
      createdAt: string;
      imageKey: string;
    }>();
  return rows.results.map((row) => ({
    id: row.id,
    title: row.body || row.alt,
    channelName: row.name,
    kind: "flare",
    href: `/${row.kind === "creator" ? "creators" : "brands"}/${encodeURIComponent(row.slug)}#flare-${encodeURIComponent(row.id)}`,
    ...flareTileImage(row),
  }));
}

/** A Flare packaged with the site is drawn from its own file and smaller copies; any other
 * Flare from its image route. */
function flareTileImage(row: { id: string; slug: string; createdAt: string; imageKey: string }) {
  const packaged = staticFlarePath(row.imageKey);
  const srcSet = packagedImageSet(packaged);
  if (packaged && srcSet) return { image: packaged, srcSet };
  return {
    responsive: true,
    image: `/api/v1/channels/${encodeURIComponent(row.slug)}/flares/${encodeURIComponent(row.id)}/image?v=${encodeURIComponent(row.createdAt)}`,
  };
}
