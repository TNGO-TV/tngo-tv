import { isFourByFive } from "../domain/mobile-catalogue";
import { listPublicFlares } from "./brand-flares";
import { getPublishedCreatorProfiles } from "./creator-public-profiles";
import { getPublicCreatorFilms } from "./public-creator-film";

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
  await Promise.all(profiles.map(async profile => {
    try {
      for (const film of await getPublicCreatorFilms(profile.slug)) {
        // A landscape profile hero cannot fill a portrait Story slot.
        const item = { id: film.id, title: film.title, href: film.watchPagePath, image: film.shortForm ? null : film.artworkPath || null, alt: "" };
        (film.shortForm ? rows.stories : rows.films).push(item);
      }
    } catch { /* this channel's films stay out; the row keeps its placeholders */ }
    try {
      for (const flare of await listPublicFlares(profile.slug)) {
        if (!isFourByFive({ width: Number(flare.width), height: Number(flare.height) })) continue;
        rows.flares.push({ id: flare.id, title: profile.name, href: `${profile.channelPath}#creator-flares`, image: flare.imagePath, alt: flare.alt });
      }
    } catch { /* same */ }
  }));
  rows.films = rows.films.slice(0, ROW_LIMIT);
  rows.stories = rows.stories.slice(0, ROW_LIMIT);
  rows.flares = rows.flares.slice(0, ROW_LIMIT);
  return rows;
}
