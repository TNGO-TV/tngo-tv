import { creatorDirectoryFlares } from "./brand-flares";
import { getPublishedCreatorProfiles } from "./creator-public-profiles";
import { creatorDirectoryFilms } from "./public-creator-film";

/** Public, allowlisted fields only. Every row falls back to placeholder tiles when empty. */
export type CreatorHomeMedia = { id: string; title: string; href: string; image: string | null; alt: string };
export type CreatorHomeRows = {
  films: CreatorHomeMedia[];
  stories: CreatorHomeMedia[];
  flares: CreatorHomeMedia[];
};

const CHANNEL_LIMIT = 12;
const ROW_LIMIT = 12;

export async function getCreatorHomeRows(): Promise<CreatorHomeRows> {
  const rows: CreatorHomeRows = { films: [], stories: [], flares: [] };
  let profiles: Awaited<ReturnType<typeof getPublishedCreatorProfiles>> = [];
  try { profiles = (await getPublishedCreatorProfiles()).slice(0, CHANNEL_LIMIT); } catch { return rows; }
  const bySlug = new Map(profiles.map(profile => [profile.slug, profile]));
  const [films, flares] = await Promise.all([
    creatorDirectoryFilms(profiles).catch(() => []),
    creatorDirectoryFlares([...bySlug.keys()]).catch(() => []),
  ]);
  for (const film of films) {
    const item = { id: film.id, title: film.title, href: film.watchPagePath, image: film.shortForm ? null : film.artworkPath || null, alt: "" };
    (film.shortForm ? rows.stories : rows.films).push(item);
  }
  for (const flare of flares) {
    const profile = bySlug.get(flare.slug);
    if (profile) rows.flares.push({ id: flare.id, title: profile.name, href: `${profile.channelPath}#creator-flares`, image: flare.imagePath, alt: flare.alt });
  }
  rows.films = rows.films.slice(0, ROW_LIMIT);
  rows.stories = rows.stories.slice(0, ROW_LIMIT);
  rows.flares = rows.flares.slice(0, ROW_LIMIT);
  return rows;
}
