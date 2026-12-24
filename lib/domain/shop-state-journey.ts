export type StateJourneyTier = "express" | "waiting-period" | "permit-guided";

export type UsStateJourney = {
  code: string;
  name: string;
  tier: StateJourneyTier;
  pickupBadge: string;
  pickupHeadline: string;
  pickupDetail: string;
  fflChecklist: readonly string[];
};

const EXPRESS_STATES: ReadonlyArray<[string, string]> = [
  ["AL", "Alabama"],
  ["AK", "Alaska"],
  ["AZ", "Arizona"],
  ["AR", "Arkansas"],
  ["GA", "Georgia"],
  ["ID", "Idaho"],
  ["IN", "Indiana"],
  ["IA", "Iowa"],
  ["KS", "Kansas"],
  ["KY", "Kentucky"],
  ["LA", "Louisiana"],
  ["MS", "Mississippi"],
  ["MO", "Missouri"],
  ["MT", "Montana"],
  ["NV", "Nevada"],
  ["NH", "New Hampshire"],
  ["ND", "North Dakota"],
  ["OH", "Ohio"],
  ["OK", "Oklahoma"],
  ["PA", "Pennsylvania"],
  ["SC", "South Carolina"],
  ["SD", "South Dakota"],
  ["TN", "Tennessee"],
  ["TX", "Texas"],
  ["UT", "Utah"],
  ["VA", "Virginia"],
  ["WV", "West Virginia"],
  ["WI", "Wisconsin"],
  ["WY", "Wyoming"],
];

const WAITING_PERIOD_STATES: ReadonlyArray<[string, string, string, string]> = [
  [
    "CA",
    "California",
    "10-Day State Window",
    "California has a 10-day waiting period. It starts when you complete the paperwork at your dealer. Bring your Firearm Safety Certificate (FSC).",
  ],
  [
    "CO",
    "Colorado",
    "3-Day State Window",
    "Colorado has a 3-day waiting period after your dealer starts the background check.",
  ],
  [
    "FL",
    "Florida",
    "3-Day Window (Waived w/ CWL)",
    "Florida has a 3-day waiting period. It is waived if you hold a valid Florida Concealed Weapon License (CWL).",
  ],
  ["ME", "Maine", "72-Hour State Window", "Maine has a 72-hour waiting period."],
  [
    "NM",
    "New Mexico",
    "7-Day Window (Waived w/ CHL)",
    "New Mexico has a 7-day waiting period. It is waived with a valid New Mexico Concealed Handgun License.",
  ],
  [
    "VT",
    "Vermont",
    "72-Hour State Window",
    "Vermont has a 72-hour waiting period after your dealer submits the background check.",
  ],
  [
    "WA",
    "Washington",
    "10-Business-Day Window",
    "Washington has a 10-business-day waiting period and requires proof of a safety course.",
  ],
];

const PERMIT_GUIDED_STATES: ReadonlyArray<[string, string, string, string]> = [
  [
    "CT",
    "Connecticut",
    "State Eligibility Cert",
    "Bring your Connecticut Pistol Permit or Eligibility Certificate.",
  ],
  ["DE", "Delaware", "Permit Guided", "Your dealer checks the permit Delaware requires."],
  [
    "HI",
    "Hawaii",
    "Permit to Acquire",
    "Hawaii requires a Permit to Acquire and has a 14-day waiting period.",
  ],
  [
    "IL",
    "Illinois",
    "FOID + 72-Hour Window",
    "Bring your FOID card. Illinois has a 72-hour waiting period.",
  ],
  [
    "MD",
    "Maryland",
    "HQL Guided (Handguns)",
    "Handguns need a Maryland Handgun Qualification License (HQL) and have a 7-day waiting period.",
  ],
  ["MA", "Massachusetts", "LTC / FID Guided", "Bring your Massachusetts LTC or FID card."],
  [
    "MI",
    "Michigan",
    "CPL or Purchase License",
    "Bring your Michigan CPL or a License to Purchase.",
  ],
  [
    "MN",
    "Minnesota",
    "Permit to Purchase / Carry",
    "Bring your Minnesota Permit to Carry or Permit to Purchase.",
  ],
  [
    "NE",
    "Nebraska",
    "Purchase Cert / CHP",
    "Handguns need a Nebraska Concealed Handgun Permit or Firearm Purchase Certificate.",
  ],
  [
    "NJ",
    "New Jersey",
    "FID / Handgun Permit",
    "Bring your New Jersey FID card. Handguns also need a Handgun Purchase Permit.",
  ],
  [
    "NY",
    "New York",
    "State License Guided",
    "Your dealer checks the New York license or semi-automatic endorsement you need.",
  ],
  [
    "NC",
    "North Carolina",
    "Same-Day Local FFL",
    "Your dealer runs the background check at the counter.",
  ],
  ["OR", "Oregon", "State Check Guided", "Your dealer runs the Oregon State Police check."],
  [
    "RI",
    "Rhode Island",
    "7-Day Window",
    "Rhode Island has a 7-day waiting period. Handguns need a Blue Card or carry permit.",
  ],
];

export const US_STATE_JOURNEYS: readonly UsStateJourney[] = [
  ...EXPRESS_STATES.map(([code, name]) => ({
    code,
    name,
    tier: "express" as const,
    pickupBadge: "No state waiting period",
    pickupHeadline: `Pickup in ${name}`,
    pickupDetail: `Your dealer runs the background check when you pick up. ${name} does not add a waiting period.`,
    fflChecklist: [
      "Valid government photo ID with current address",
      "Your TNGO order confirmation",
      "Form 4473, completed at the dealer",
    ],
  })),
  ...WAITING_PERIOD_STATES.map(([code, name, pickupBadge, pickupDetail]) => ({
    code,
    name,
    tier: "waiting-period" as const,
    pickupBadge,
    pickupHeadline: `Pickup in ${name}`,
    pickupDetail,
    fflChecklist: [
      "Valid government photo ID with current address",
      "Any state safety certificate or carry permit",
      "Form 4473, completed at the dealer",
    ],
  })),
  ...PERMIT_GUIDED_STATES.map(([code, name, pickupBadge, pickupDetail]) => ({
    code,
    name,
    tier: "permit-guided" as const,
    pickupBadge,
    pickupHeadline: `Pickup in ${name}`,
    pickupDetail,
    fflChecklist: [
      "Valid government photo ID with current address",
      `Your ${name} permit or license, where required`,
      "Form 4473, completed at the dealer",
    ],
  })),
].sort((a, b) => a.name.localeCompare(b.name));

export function getStateJourney(code: string): UsStateJourney {
  const upper = code.trim().toUpperCase();
  return (
    US_STATE_JOURNEYS.find((s) => s.code === upper) ??
    US_STATE_JOURNEYS.find((s) => s.code === "TX")!
  );
}

export type ShopCollectionDef = {
  slug: string;
  title: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  filterMode: "collection" | "query";
  filterValue: string;
};

export const SHOP_COLLECTIONS: readonly ShopCollectionDef[] = [
  {
    slug: "tngo-collabs",
    title: "TNGO Collabs",
    description:
      "We make limited runs of gear with the brands you see on TNGO, including custom Cerakote finishes and monthly kit boxes.",
    seoTitle: "TNGO Collabs | TNGO Store",
    seoDescription:
      "We make limited runs of gear with the brands you see on TNGO, including custom Cerakote finishes and monthly kit boxes.",
    filterMode: "collection",
    filterValue: "tngo-collabs",
  },
  {
    slug: "firearms",
    title: "Firearms",
    description: "Rifles and handguns. Each one ships to a licensed dealer you choose.",
    seoTitle: "Firearms | TNGO Store",
    seoDescription: "Rifles and handguns. Each one ships to a licensed dealer you choose.",
    filterMode: "query",
    filterValue: "firearms",
  },
  {
    slug: "optics",
    title: "Optics and sights",
    description: "Rifle scopes, red dots and mounts, shipped to your address.",
    seoTitle: "Optics and sights | TNGO Store",
    seoDescription: "Rifle scopes, red dots and mounts, shipped to your address.",
    filterMode: "query",
    filterValue: "optics",
  },
  {
    slug: "ammunition",
    title: "Ammunition",
    description: "Match and range ammunition for rifle and pistol.",
    seoTitle: "Ammunition | TNGO Store",
    seoDescription: "Match and range ammunition for rifle and pistol.",
    filterMode: "query",
    filterValue: "ammunition",
  },
  {
    slug: "accessories",
    title: "Accessories and range kit",
    description: "Slings, bipods, cases, hearing protection, magazines and cleaning kits.",
    seoTitle: "Accessories and range kit | TNGO Store",
    seoDescription: "Slings, bipods, cases, hearing protection, magazines and cleaning kits.",
    filterMode: "query",
    filterValue: "accessories",
  },
  {
    slug: "apparel",
    title: "Apparel",
    description: "Range clothing, hats and TNGO merchandise.",
    seoTitle: "Apparel | TNGO Store",
    seoDescription: "Range clothing, hats and TNGO merchandise.",
    filterMode: "query",
    filterValue: "apparel",
  },
];

export function findShopCollection(slug: string): ShopCollectionDef | undefined {
  const normalized = slug.trim().toLowerCase();
  return SHOP_COLLECTIONS.find((c) => c.slug === normalized);
}
