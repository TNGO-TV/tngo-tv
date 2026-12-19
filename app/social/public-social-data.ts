import { listBrandFeedFlares } from "../../lib/server/brand-social";
import { getPublicFlaresPage } from "../../lib/server/public-flares";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
import { logError } from "../../lib/server/log";
import type { PublicSocialData } from "./social-public";

/** Only existing publication-gated sources enter the visitor feed. Member data stays private. */
export async function publicSocialData(): Promise<PublicSocialData> {
  const [flares, stories, channels] = await Promise.allSettled([
    listBrandFeedFlares(),
    getPublicFlaresPage(null, null),
    getVerifiedFoundingBrandChannels(),
  ]);
  for (const result of [flares, stories, channels]) {
    if (result.status === "rejected") logError("social.public.preview", result.reason);
  }
  return {
    flares: flares.status === "fulfilled" ? flares.value : [],
    stories:
      stories.status === "fulfilled"
        ? stories.value.items.map((film) => ({
            id: film.id,
            name: film.channelName,
            caption: film.title,
            poster: film.thumbnailPath ?? film.artworkPath ?? "",
            href: `/watch/films/${encodeURIComponent(film.id)}`,
            endpoint:
              film.playbackEndpoint ??
              `/api/v1/official-channel-media/${encodeURIComponent(film.id)}/playback`,
          }))
        : [],
    channels:
      channels.status === "fulfilled"
        ? channels.value.map((channel) => ({
            slug: channel.slug,
            name: channel.name,
            href: channel.channelPath,
            logo: channel.logo.compact || channel.logo.card || channel.logo.hero,
            surface: channel.logo.surface,
          }))
        : [],
    unavailable:
      flares.status === "rejected" ||
      stories.status === "rejected" ||
      channels.status === "rejected",
  };
}
