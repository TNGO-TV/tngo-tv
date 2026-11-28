import {
  foundingBrandMediaReviewChannels,
  type FoundingBrandArtworkOption,
} from "../domain/founding-brand-media-review";
import { getVerifiedFoundingBrandChannels } from "./founding-brand-channels";

export type MediaReviewChannel = {
  id: string;
  slug: string;
  name: string;
  officialChannelDisclosure: string;
  logo: { compact: string; alt: string; surface: "light" | "dark" };
  sectionOptions: string[];
  artworkOptions: FoundingBrandArtworkOption[];
};

/** Studio review retains legacy choices and admits new brands only after profile approval. */
export async function getMediaReviewChannels(): Promise<MediaReviewChannel[]> {
  const channels = new Map<string, MediaReviewChannel>(
    foundingBrandMediaReviewChannels.map((channel) => [channel.slug, channel]),
  );
  for (const channel of await getVerifiedFoundingBrandChannels()) {
    if (channels.has(channel.slug)) continue;
    channels.set(channel.slug, {
      id: channel.id,
      slug: channel.slug,
      name: channel.name,
      officialChannelDisclosure: channel.officialChannelDisclosure,
      logo: channel.logo,
      sectionOptions: ["Official films"],
      artworkOptions: [
        {
          path: channel.hero.image,
          label: "Approved brand channel artwork",
          orientation: "landscape",
        },
      ],
    });
  }
  return [...channels.values()];
}
