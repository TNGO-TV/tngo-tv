export type LaunchManufacturerChannel = {
  id: string;
  slug: string;
  name: string;
  description: string;
  socialLinks: {provider: string; label: string; profileUrl: string; handle: string}[];
  featuredVideoIds: string[];
  officialChannelDisclosure: string;
  relationshipDisclosure: string;
  defaultDisclosure: string;
  pilotLabel: string;
  channelPath: string;
  hero: {image: string; mobileImage?: string; alt: string; position: string};
  contact: {officialUrl: string; recipients: {id: string; label: string; email: string}[]};
  logo: {card: string; compact: string; hero: string; alt: string; surface: "light" | "dark"};
};

export const launchManufacturerChannels: readonly LaunchManufacturerChannel[] = [];

export function launchManufacturerById(id: string) {
  return launchManufacturerChannels.find((channel) => channel.id === id) ?? null;
}
