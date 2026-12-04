import {
  getPublicBrandShortFormCandidates,
  type ShortFormCursor,
  type PublicWatchFilm,
} from "./public-watch-film";
import { getPublicCreatorShortFormCandidates } from "./public-creator-film";

/** Chronological discovery only. Each source still applies its own reviewed publication authority. */
export async function getPublicFlaresPage(
  channelSlug: string | null,
  cursor: ShortFormCursor | null,
) {
  const [brands, creators] = await Promise.all([
    getPublicBrandShortFormCandidates(channelSlug, cursor),
    getPublicCreatorShortFormCandidates(channelSlug, cursor),
  ]);
  // IDs are global official_channel_media primary keys. ISO timestamps compare exactly as SQLite text.
  const candidates = [...brands, ...creators].sort((a, b) =>
    a.publishedAt < b.publishedAt
      ? 1
      : a.publishedAt > b.publishedAt
        ? -1
        : a.id < b.id
          ? 1
          : a.id > b.id
            ? -1
            : 0,
  );
  const items: PublicWatchFilm[] = [];
  let scanned = 0;
  for (const candidate of candidates.slice(0, 48)) {
    scanned++;
    if (candidate.film?.shortForm) items.push(candidate.film);
    if (items.length === 24) break;
  }
  const last = candidates[scanned - 1];
  return {
    items,
    next:
      last && scanned < candidates.length ? { publishedAt: last.publishedAt, id: last.id } : null,
  };
}
