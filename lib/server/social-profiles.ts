import { getD1 } from "../../db";
import { socialProfile, visibleProfile } from "./social";
import { textValue, opaqueId, SocialError } from "../domain/social";
import { listPublicWatchFilms } from "./public-watch-film";
import { listPublicCreatorWatchFilms } from "./public-creator-film";
import { getPublicFlaresPage } from "./public-flares";
import { listSocialStories } from "./social-stories";
export async function socialProfileMedia(viewer: string, target: string, kind: string) {
  const profile = await socialProfile(viewer, target);
  if (!["films", "stories"].includes(kind)) throw new SocialError("INVALID_MEDIA");
  const films = profile.channel_slug
    ? kind === "stories"
      ? (await getPublicFlaresPage(profile.channel_slug, null)).items
      : profile.type === "creator"
        ? await listPublicCreatorWatchFilms(profile.channel_slug)
        : profile.type === "brand"
          ? await listPublicWatchFilms({ channelSlug: profile.channel_slug })
          : []
    : [];
  const stories = kind === "stories" ? await listSocialStories(viewer, "discover", profile.id) : [];
  return {
    items: films
      .filter((item) => item.thumbnailPath)
      .map((item) => ({
        id: item.id,
        title: item.title,
        image: item.thumbnailPath,
        href: "/watch/films/" + encodeURIComponent(item.id),
      })),
    stories,
  };
}
export async function socialConnections(
  viewer: string,
  target: string,
  mode: string,
  beforeName = "",
  beforeId = "",
) {
  await socialProfile(viewer, target);
  if (!["followers", "following"].includes(mode)) throw new SocialError("INVALID_MODE");
  const name = textValue(beforeName, 80),
    cursor = beforeId ? opaqueId(beforeId) : "";
  const rows = await getD1()
    .prepare(
      `WITH viewer AS(SELECT ? id) SELECT p.id,p.name,p.type,p.verified,
      EXISTS(SELECT 1 FROM social_follows WHERE follower_id=(SELECT id FROM viewer) AND following_id=p.id) following
      FROM social_profiles p WHERE ${visibleProfile} AND EXISTS(SELECT 1 FROM social_follows f WHERE (?='followers' AND f.following_id=? AND f.follower_id=p.id) OR (?='following' AND f.follower_id=? AND f.following_id=p.id))
      AND (?='' OR p.name>? OR (p.name=? AND p.id>?)) ORDER BY p.name,p.id LIMIT 48`,
    )
    .bind(viewer, mode, target, mode, target, cursor, name, name, cursor)
    .all<{ id: string; name: string; type: string; verified: number; following: number }>();
  const profiles = rows.results ?? [],
    last = profiles.at(-1);
  return {
    profiles,
    next: profiles.length === 48 && last ? { name: last.name, id: last.id } : null,
  };
}
/** Native Academy is optional until T3's migration is integrated; an empty native catalogue never falls back to legacy courses. */
export async function nativeSocialCourses(viewer: string, target: string) {
  const profile = await socialProfile(viewer, target);
  if (profile.type !== "instructor") return [];
  const db = getD1(),
    native = await db
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='courses'")
      .first();
  if (!native) return null;
  const rows = await db
    .prepare(
      `SELECT c.id,c.slug,c.title,c.cover_key,c.price_minor,c.currency FROM courses c JOIN social_profiles p ON p.account_user_id=c.instructor_user_id
      WHERE p.id=? AND c.organization_id='org_tngo' AND c.status='published' ORDER BY c.title,c.id LIMIT 60`,
    )
    .bind(profile.id)
    .all<{
      id: string;
      slug: string;
      title: string;
      cover_key: string | null;
      price_minor: number;
      currency: string;
    }>();
  return (rows.results ?? []).map((course) => ({
    id: course.id,
    slug: course.slug,
    title: course.title,
    coverUrl: course.cover_key ? "/api/academy/covers/" + encodeURIComponent(course.slug) : null,
    priceMinor: course.price_minor,
    currency: course.currency,
    accessModel: course.price_minor > 0 ? "paid" : "free",
  }));
}
