import { launchManufacturerChannels } from "./manufacturer-channels";

export type FoundingBrandArtworkOption = {
  path: string;
  label: string;
  orientation: "landscape" | "portrait" | "square";
};

export const foundingBrandMediaReviewChannels = launchManufacturerChannels.map((channel) => ({
  id: channel.id,
  slug: channel.slug,
  name: channel.name,
  officialChannelDisclosure: channel.officialChannelDisclosure,
  logo: channel.logo,
  sectionOptions: [] as string[],
  artworkOptions: [] as FoundingBrandArtworkOption[],
}));

export type FoundingBrandMediaReviewChannel = (typeof foundingBrandMediaReviewChannels)[number];

export function foundingBrandMediaReviewBySlug(slug: string) {
  return foundingBrandMediaReviewChannels.find((channel) => channel.slug === slug) ?? null;
}

export function foundingBrandMediaReviewById(id: string) {
  return foundingBrandMediaReviewChannels.find((channel) => channel.id === id) ?? null;
}

export function isAllowedFoundingBrandSection(slug: string, value: string) {
  const channel = foundingBrandMediaReviewBySlug(slug);
  return Boolean(channel?.sectionOptions.some((option) => option === value));
}

export function isAllowedFoundingBrandArtwork(slug: string, value: string) {
  const channel = foundingBrandMediaReviewBySlug(slug);
  return Boolean(channel?.artworkOptions.some((option) => option.path === value));
}
