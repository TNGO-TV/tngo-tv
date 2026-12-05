import { launchManufacturerChannels } from "./manufacturer-channels";

export type FoundingBrandArtworkOption = {
  path: string;
  label: string;
  orientation: "landscape" | "portrait" | "square";
};

const optionsBySlug = {
  "pof-usa": {
    sectionOptions: ["Meet the line up"],
    artworkOptions: [
      {
        path: "/brands/pof/media/pof-rifle-lakeside.webp",
        label: "Lakeside product hero",
        orientation: "landscape",
      },
      {
        path: "/brands/pof/media/pof-rifle-mountain-rock.webp",
        label: "Mountain product landscape",
        orientation: "landscape",
      },
      {
        path: "/brands/pof/media/pof-compact-rifle-sunset.webp",
        label: "Square sunset product card",
        orientation: "square",
      },
      {
        path: "/brands/pof/media/pof-lever-action-sunset.webp",
        label: "Portrait sunset product image",
        orientation: "portrait",
      },
      {
        path: "/brands/pof/media/pof-rifle-industrial.webp",
        label: "Industrial product portrait",
        orientation: "portrait",
      },
    ],
  },
  "hardy-rifles": {
    sectionOptions: ["Meet the line up", "How it’s made", "Class Hardy"],
    artworkOptions: [],
  },
  "archon-firearms": {
    sectionOptions: ["Archon in motion", "Control", "Versatility"],
    artworkOptions: [],
  },
  "grayboe-rifle-stocks": {
    sectionOptions: ["Meet the line up"],
    artworkOptions: [],
  },
} as const satisfies Record<
  string,
  {
    sectionOptions: readonly string[];
    artworkOptions: readonly FoundingBrandArtworkOption[];
  }
>;

export const foundingBrandMediaReviewChannels = launchManufacturerChannels.map((channel) => ({
  id: channel.id,
  slug: channel.slug,
  name: channel.name,
  officialChannelDisclosure: channel.officialChannelDisclosure,
  logo: channel.logo,
  sectionOptions: [...optionsBySlug[channel.slug].sectionOptions],
  artworkOptions: [...optionsBySlug[channel.slug].artworkOptions],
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
