export const launchManufacturerChannels = [
  {
    id: "channel_manufacturer_d0cdc8c13252ee71",
    slug: "pof-usa",
    name: "POF USA",
    description:
      "Manufacturer-published product education, familiarisation, maintenance and company programming from POF USA.",
    relationshipDisclosure: "",
    defaultDisclosure:
      "Produced and supplied by POF USA; manufacturer-published content.",
    pilotLabel: "Brand onboarding",
  },
  {
    id: "channel_manufacturer_079d83040836190d",
    slug: "hardy-rifles",
    name: "Hardy Rifles",
    description:
      "Hardy Rifles’ official channel for product films, owner education, engineering explainers and stories from the field.",
    relationshipDisclosure:
      "A company related to TNGO is Hardy Rifles' U.S. distributor. This commercial relationship does not control TNGO editorial coverage.",
    defaultDisclosure:
      "From Hardy Rifles’ official channel. Source provenance retained internally.",
    pilotLabel: "Verified Brand",
  },
  {
    id: "channel_manufacturer_c0628219d1c60484",
    slug: "archon-firearms",
    name: "Archon Firearms",
    description:
      "Manufacturer-published product education, familiarisation, maintenance and company programming from Archon Firearms.",
    relationshipDisclosure: "",
    defaultDisclosure:
      "Produced and supplied by Archon Firearms; manufacturer-published content.",
    pilotLabel: "Brand onboarding",
  },
] as const;

export type LaunchManufacturerChannel = (typeof launchManufacturerChannels)[number];

export function launchManufacturerById(id: string) {
  return launchManufacturerChannels.find((channel) => channel.id === id) ?? null;
}
