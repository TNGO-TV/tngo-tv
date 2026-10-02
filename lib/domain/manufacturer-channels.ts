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
    hero: {
      image: "/brands/pof/media/pof-rifle-mountain-rock.webp",
      alt: "POF USA rifle displayed on mountain rock",
      position: "center 58%",
    },
    contact: {
      officialUrl: "https://www.pof-usa.com/contact/",
      recipients: [
        { id: "sales", label: "Product and sales enquiry", email: "sales@pof-usa.com" },
        { id: "technical", label: "Technical support", email: "technical@pof-usa.com" },
      ],
    },
    logo: {
      card: "/brands/pof/pof-horizontal-black.png",
      compact: "/brands/pof/pof-compact.png",
      hero: "/brands/pof/pof-horizontal-white.png",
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
    hero: {
      image: "/hardy/carbon-hunter-hero.webp",
      alt: "Hardy Carbon Hunter rifle in a dark studio setting",
      position: "center 52%",
    },
    contact: {
      officialUrl: "https://www.hardyrifle.com/contact-us",
      recipients: [
        { id: "sales-nz", label: "Sales — New Zealand", email: "sales@hardyrifle.co.nz" },
        { id: "sales-international", label: "Sales — outside New Zealand", email: "int@hardyrifle.co.nz" },
        { id: "technical", label: "Technical enquiry", email: "info@hardyrifle.co.nz" },
      ],
    },
    logo: {
      card: "/hardy/hardy-logo-black.png",
      compact: "/hardy/hardy-logo-black.png",
      hero: "/hardy/hardy-logo-white.png",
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
    hero: {
      image: "/brands/archon/media/archon-pistol-lineup-red.webp",
      alt: "Archon Firearms pistol lineup on a deep red background",
      position: "center",
    },
    contact: {
      officialUrl: "https://archonfirearms.com/#contact",
      recipients: [
        { id: "general", label: "General enquiry", email: "info@archonfirearms.com" },
      ],
    },
    logo: {
      card: "/brands/archon/archon-wordmark-white-transparent.png",
      compact: "/brands/archon/archon-black-back-v3.png",
      hero: "/brands/archon/archon-wordmark-white-transparent.png",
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
    hero: {
      image: "/brands/grayboe/media/grayboe-phoenix-2-mountains.webp",
      alt: "Grayboe rifle stock and rifle overlooking mountain country",
      position: "center 54%",
    },
    contact: {
      officialUrl: "https://www.grayboe.com/pages/contacting-grayboe",
      recipients: [
        { id: "support", label: "Product and support enquiry", email: "support@grayboe.com" },
        { id: "sales", label: "Sales and order enquiry", email: "sales@grayboe.com" },
      ],
    },
    logo: {
      card: "/brands/grayboe/grayboe-wordmark-black.png",
      compact: "/brands/grayboe/grayboe-wordmark-black.png",
      hero: "/brands/grayboe/grayboe-wordmark-white.png",
      alt: "Grayboe official wordmark",
      surface: "light",
    },
  },
] as const;

export type LaunchManufacturerChannel = (typeof launchManufacturerChannels)[number];

export function launchManufacturerById(id: string) {
  return launchManufacturerChannels.find((channel) => channel.id === id) ?? null;
}
