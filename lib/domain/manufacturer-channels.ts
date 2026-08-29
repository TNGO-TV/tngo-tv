export const launchManufacturerChannels = [
  {
    id: "channel_manufacturer_d0cdc8c13252ee71",
    slug: "pof-usa",
    name: "POF USA",
    description:
      "POF USA’s official channel for product education, familiarisation, maintenance and company programming.",
    relationshipDisclosure: "",
    officialChannelDisclosure: "From POF USA’s official channel.",
    defaultDisclosure: "From POF USA’s official channel.",
    pilotLabel: "Verified Brand",
    channelPath: "/manufacturers/pof-usa",
    logo: {
      card: "/brands/pof/pof-horizontal-black.png",
      compact: "/brands/pof/pof-compact.png",
      alt: "POF USA official logo",
      surface: "light",
    },
  },
  {
    id: "channel_manufacturer_079d83040836190d",
    slug: "hardy-rifles",
    name: "Hardy Rifles",
    description:
      "Hardy Rifles’ official channel for product films, owner education, engineering explainers and stories from the field.",
    relationshipDisclosure:
      "A company related to TNGO is Hardy Rifles' U.S. distributor. This commercial relationship does not control TNGO editorial coverage.",
    officialChannelDisclosure: "From Hardy Rifles’ official channel.",
    defaultDisclosure: "From Hardy Rifles’ official channel.",
    pilotLabel: "Verified Brand",
    channelPath: "/manufacturers/hardy-rifles",
    logo: {
      card: "/hardy/hardy-logo-black.png",
      compact: "/hardy/hardy-logo-black.png",
      alt: "Hardy No Compromise emblem",
      surface: "light",
    },
  },
  {
    id: "channel_manufacturer_c0628219d1c60484",
    slug: "archon-firearms",
    name: "Archon Firearms",
    description:
      "Archon Firearms’ official channel for product education, familiarisation, maintenance and company programming.",
    relationshipDisclosure: "",
    officialChannelDisclosure: "From Archon Firearms’ official channel.",
    defaultDisclosure: "From Archon Firearms’ official channel.",
    pilotLabel: "Verified Brand",
    channelPath: "/manufacturers/archon-firearms",
    logo: {
      card: "/brands/archon/archon-black-back-v4.png",
      compact: "/brands/archon/archon-black-back-v3.png",
      dark: "/brands/archon/archon-black-back-v4.png",
      light: "/brands/archon/archon-bright-back-v4.png",
      alt: "Archon Firearms official logo",
      surface: "dark",
    },
  },
  {
    id: "channel_manufacturer_8ccca35bf9c8b067",
    slug: "grayboe-rifle-stocks",
    name: "Grayboe Rifle Stocks",
    description:
      "Grayboe Rifle Stocks’ official channel for stock education, product journeys, fitment guidance and stories from the field.",
    relationshipDisclosure: "",
    officialChannelDisclosure: "From Grayboe Rifle Stocks’ official channel.",
    defaultDisclosure: "From Grayboe Rifle Stocks’ official channel.",
    pilotLabel: "Verified Brand",
    channelPath: "/manufacturers/grayboe-rifle-stocks",
    logo: {
      card: "/brands/grayboe/grayboe-wordmark-black.png",
      compact: "/brands/grayboe/grayboe-wordmark-black.png",
      alt: "Grayboe official wordmark",
      surface: "light",
    },
  },
] as const;

export type LaunchManufacturerChannel = (typeof launchManufacturerChannels)[number];

export function launchManufacturerById(id: string) {
  return launchManufacturerChannels.find((channel) => channel.id === id) ?? null;
}
