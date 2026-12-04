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
    artworkOptions: [
      {
        path: "/brands/hardy/media/hardy-hybrid-receiver-detail.webp",
        label: "Premium carbon receiver and scope detail",
        orientation: "landscape",
      },
      {
        path: "/brands/hardy/media/hardy-hybrid-studio-rifles.webp",
        label: "Dark studio product pairing",
        orientation: "landscape",
      },
      {
        path: "/brands/hardy/media/hardy-project-x-key-art.webp",
        label: "Project X branded key art",
        orientation: "portrait",
      },
      {
        path: "/brands/hardy/media/hardy-founders-dan-kaytie.webp",
        label: "Black-and-white founder portrait",
        orientation: "portrait",
      },
      {
        path: "/brands/hardy/media/hardy-founder-dan-portrait.webp",
        label: "Warm founder portrait",
        orientation: "portrait",
      },
      {
        path: "/brands/hardy/media/hardy-hunter-forest.webp",
        label: "Forest field-use scene",
        orientation: "landscape",
      },
    ],
  },
  "archon-firearms": {
    sectionOptions: ["Archon in motion", "Control", "Versatility"],
    artworkOptions: [
      {
        path: "/brands/archon/media/archon-pistol-lineup-red.webp",
        label: "Four-pistol lineup hero",
        orientation: "landscape",
      },
      {
        path: "/brands/archon/media/archon-type-b-slide-detail.webp",
        label: "Cinematic Type B detail",
        orientation: "landscape",
      },
      {
        path: "/brands/archon/media/archon-type-b-handling-portrait.webp",
        label: "Atmospheric handling portrait",
        orientation: "portrait",
      },
      {
        path: "/brands/archon/media/archon-type-b-black-profile.webp",
        label: "Minimal profile with negative space",
        orientation: "landscape",
      },
      {
        path: "/brands/archon/media/archon-three-pistol-configurations.webp",
        label: "Three-pistol configuration layout",
        orientation: "portrait",
      },
      {
        path: "/brands/archon/media/archon-modular-grip-detail.webp",
        label: "Modular grip texture detail",
        orientation: "landscape",
      },
    ],
  },
  "grayboe-rifle-stocks": {
    sectionOptions: ["Meet the line up"],
    artworkOptions: [
      {
        path: "/brands/grayboe/media/grayboe-flagstaff-mountain-binos.webp",
        label: "Flagstaff mountain field scene",
        orientation: "landscape",
      },
      {
        path: "/brands/grayboe/media/grayboe-flagstaff-mountain-rifle.webp",
        label: "Mountain product landscape",
        orientation: "landscape",
      },
      {
        path: "/brands/grayboe/media/grayboe-halo-stock-stump.webp",
        label: "Halo stock product profile",
        orientation: "landscape",
      },
      {
        path: "/brands/grayboe/media/grayboe-phoenix-2-forest.webp",
        label: "Phoenix 2 forest lifestyle image",
        orientation: "landscape",
      },
      {
        path: "/brands/grayboe/media/grayboe-phoenix-2-mountains.webp",
        label: "Phoenix 2 mountain product image",
        orientation: "landscape",
      },
      {
        path: "/brands/grayboe/media/grayboe-eagle-product-profile.webp",
        label: "Wide Eagle product profile",
        orientation: "landscape",
      },
    ],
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
