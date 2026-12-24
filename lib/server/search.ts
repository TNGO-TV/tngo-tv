import { getD1 } from "../../db";
import { getPublicWatchFilm } from "./public-watch-film";
import { getVerifiedBrandChannel } from "./founding-brand-channels";
import { publicSearchCourse } from "./search-courses";
import { getNewsArticle } from "./news";
import { getSocialFlare, socialProfile } from "./social";
import { visibleSocialStory } from "./social-stories";
import { flareImagePath } from "./brand-flares";
import { logoOnWhite } from "../domain/brand-presentation";
import { articleImage, hasNewsPhoto } from "../domain/news";
import { searchExpression, type SearchTab, type SearchResult } from "../domain/search";
type Candidate = { id: string; kind: SearchTab; target_id: string };
async function permittedResult(
  candidate: Candidate,
  viewer: string | null,
): Promise<SearchResult | null> {
  const { id, kind, target_id: target } = candidate,
    prefix = id.slice(0, id.indexOf(":"));
  if (prefix === "official" || prefix === "creator") {
    const film = await getPublicWatchFilm(target);
    if (!film) return null;
    return {
      id,
      kind: film.shortForm ? "stories" : "films",
      title: film.title,
      href: "/watch/films/" + encodeURIComponent(film.id),
      image: film.thumbnailPath,
    };
  }
  if (prefix === "brand") {
    const row = await getD1()
      .prepare(
        "SELECT slug FROM channels WHERE id=? AND organization_id='org_tngo' AND channel_type='manufacturer'",
      )
      .bind(target)
      .first<{ slug: string }>();
    const brand = row ? await getVerifiedBrandChannel(row.slug) : null;
    if (!brand) return null;
    const logo = brand.logo ? logoOnWhite(brand.logo) : null;
    return {
      id,
      kind,
      title: brand.name,
      href: "/brands/" + encodeURIComponent(brand.slug),
      image: logo?.src || undefined,
      imageSet: logo?.srcSet,
    };
  }
  if (prefix === "news") {
    const article = await getNewsArticle(target);
    return article
      ? {
          id,
          kind,
          title: article.headline,
          href: "/news/" + encodeURIComponent(article.slug),
          image: hasNewsPhoto(article) ? articleImage(article, 960) : undefined,
        }
      : null;
  }
  if (prefix === "d1-course") {
    const course = await publicSearchCourse(target);
    return course && course.title.trim()
      ? {
          id,
          kind,
          title: course.title,
          href: "/academy/courses/" + encodeURIComponent(course.slug),
        }
      : null;
  }
  if (prefix === "brand-flare") {
    const flare = await getD1()
      .prepare(
        "SELECT f.body,f.image_alt,f.image_key,c.slug,c.channel_type FROM brand_flares f JOIN channels c ON c.id=f.channel_id AND c.organization_id=f.organization_id WHERE f.id=? AND f.organization_id='org_tngo' AND f.status='live' AND c.verification_status='verified' AND c.publishing_status='active' AND c.channel_type IN ('manufacturer','creator') AND f.image_width>0 AND f.image_width*5=f.image_height*4",
      )
      .bind(target)
      .first<{
        body: string;
        image_alt: string;
        image_key: string;
        slug: string;
        channel_type: string;
      }>();
    return flare
      ? {
          id,
          kind,
          title: flare.body || flare.image_alt || "Flare",
          href:
            "/" +
            (flare.channel_type === "creator" ? "creators" : "brands") +
            "/" +
            encodeURIComponent(flare.slug) +
            "#flare-" +
            encodeURIComponent(target),
          image: flare.image_key.startsWith("static:")
            ? undefined
            : flareImagePath(flare.slug, target) + "?w=640",
        }
      : null;
  }
  if (!viewer) return null;
  try {
    if (prefix === "flare") {
      const flare = await getSocialFlare(viewer, target);
      if (flare.status !== "published") return null;
      return {
        id,
        kind,
        title: flare.caption || "Flare",
        href: "/social/flares/" + encodeURIComponent(flare.id),
        image: flare.images[0]
          ? "/api/social/images/" + encodeURIComponent(flare.images[0].id)
          : undefined,
      };
    }
    if (prefix === "story") {
      const story = await visibleSocialStory(viewer, target);
      return {
        id,
        kind,
        title: story.caption || "Story",
        href: "/social/stories/" + encodeURIComponent(story.id),
      };
    }
    if (prefix === "person") {
      const profile = await socialProfile(viewer, target);
      return {
        id,
        kind,
        title: profile.name,
        href: "/social/profiles/" + encodeURIComponent(profile.id),
      };
    }
  } catch (error) {
    if (error instanceof Error && "status" in error && error.status === 404) return null;
    throw error;
  }
  return null;
}
export async function searchPublished(query: string, tab: SearchTab, viewer: string | null) {
  const expression = searchExpression(query);
  if (!expression) return { items: [] };
  const rows = await getD1()
    .prepare(
      "SELECT d.id,d.kind,d.target_id FROM tngo_search_fts JOIN tngo_search_documents d ON d.rowid=tngo_search_fts.rowid WHERE tngo_search_fts MATCH ? AND (?='all' OR d.kind=?) ORDER BY bm25(tngo_search_fts,5.0,1.0),d.id LIMIT 96",
    )
    .bind(expression, tab, tab)
    .all<Candidate>();
  const items: SearchResult[] = [];
  // Bound revalidation concurrency and never expose candidate titles, totals or ranking snippets.
  for (let offset = 0; offset < (rows.results ?? []).length && items.length < 48; offset += 8) {
    const results = await Promise.all(
      rows.results.slice(offset, offset + 8).map((row) => permittedResult(row, viewer)),
    );
    items.push(
      ...results.filter(
        (item): item is SearchResult => item !== null && (tab === "all" || item.kind === tab),
      ),
    );
  }
  if (tab === "all" && items.length < 48) {
    const trimmed = query.trim();
    if (trimmed.length >= 2) {
      const like = `%${trimmed}%`;
      const eventRows = await getD1()
        .prepare(
          "SELECT id,name FROM events WHERE published=1 AND (name LIKE ? OR discipline LIKE ? OR location LIKE ?) ORDER BY date ASC,id ASC LIMIT 12",
        )
        .bind(like, like, like)
        .all<{ id: string; name: string }>()
        .catch(() => ({ results: [] as Array<{ id: string; name: string }> }));
      for (const event of eventRows.results ?? []) {
        if (items.length >= 48) break;
        items.push({
          id: "event:" + event.id,
          kind: "news",
          title: event.name,
          href: "/calendar/" + encodeURIComponent(event.id),
        });
      }
    }
  }
  return { items: items.slice(0, 48) };
}
