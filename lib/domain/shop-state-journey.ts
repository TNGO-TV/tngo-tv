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
    "Your local California FFL starts the 10-day window the day you stop in with your Firearm Safety Certificate (FSC) and notifies you the moment your firearm is ready to collect.",
  ],
  [
    "CO",
    "Colorado",
    "3-Day State Window",
    "Colorado includes a brief 3-day pickup window after your local FFL initiates the background check — they keep it locked and ready for you.",
  ],
  [
    "FL",
    "Florida",
    "3-Day Window (Waived w/ CWL)",
    "Florida has a 3-day pickup window, or same-day collection on the spot if you hold a valid Florida Concealed Weapon License (CWL).",
  ],
  [
    "ME",
    "Maine",
    "72-Hour State Window",
    "Maine uses a 72-hour pickup window from checkout — your chosen FFL notifies you as soon as it is cleared for collection.",
  ],
  [
    "NM",
    "New Mexico",
    "7-Day Window (Waived w/ CHL)",
    "New Mexico has a 7-day pickup window, or same-day collection with a valid New Mexico Concealed Handgun License.",
  ],
  [
    "VT",
    "Vermont",
    "72-Hour State Window",
    "Vermont includes a 72-hour pickup window after your local FFL submits the background check.",
  ],
  [
    "WA",
    "Washington",
    "10-Business-Day Window",
    "Your Washington FFL coordinates the state 10-business-day window and safety course verification, texting you the moment it is ready for pickup.",
  ],
];

const PERMIT_GUIDED_STATES: ReadonlyArray<[string, string, string, string]> = [
  [
    "CT",
    "Connecticut",
    "State Eligibility Cert",
    "Bring your Connecticut Pistol Permit or Eligibility Certificate to your local FFL for a smooth, same-visit handover once cleared.",
  ],
  [
    "DE",
    "Delaware",
    "Permit Guided",
    "Your Delaware FFL walks you through the standard state transfer and permit verification right at the counter.",
  ],
  [
    "HI",
    "Hawaii",
    "Permit to Acquire",
    "Your Hawaii FFL helps coordinate the local Permit to Acquire and 14-day window so everything stays simple and stress-free.",
  ],
  [
    "IL",
    "Illinois",
    "FOID + 72-Hour Window",
    "Bring your Illinois FOID card to your chosen FFL — the 72-hour window starts from order confirmation so pickup is quick once it arrives.",
  ],
  [
    "MD",
    "Maryland",
    "HQL Guided (Handguns)",
    "Long guns transfer smoothly at your local FFL; handguns use your Maryland HQL and standard 7-day state window.",
  ],
  [
    "MA",
    "Massachusetts",
    "LTC / FID Guided",
    "Bring your Massachusetts LTC or FID card to your chosen local FFL for a straightforward transfer.",
  ],
  [
    "MI",
    "Michigan",
    "CPL or Purchase License",
    "Michigan CPL holders collect same-day; otherwise your local FFL handles the standard Michigan License to Purchase right at pickup.",
  ],
  [
    "MN",
    "Minnesota",
    "Permit to Purchase / Carry",
    "Bring your Minnesota Permit to Carry or Permit to Purchase to your local FFL for a smooth pickup.",
  ],
  [
    "NE",
    "Nebraska",
    "Purchase Cert / CHP",
    "Long guns transfer same-day; handguns use your Nebraska Concealed Handgun Permit or Firearm Purchase Certificate.",
  ],
  [
    "NJ",
    "New Jersey",
    "FID / Handgun Permit",
    "Bring your New Jersey FID card (and electronic Handgun Purchase Permit for handguns) to your local FFL.",
  ],
  [
    "NY",
    "New York",
    "State License Guided",
    "Your local New York FFL guides the state license / semi-auto endorsement step cleanly so there are zero surprises at the counter.",
  ],
  [
    "NC",
    "North Carolina",
    "Same-Day Local FFL",
    "Standard NICS check at your North Carolina FFL — most buyers walk out in minutes (NC CHP speeds it up even further).",
  ],
  [
    "OR",
    "Oregon",
    "State Check Guided",
    "Your Oregon FFL handles the state OSP check directly at the counter and lets you know as soon as it clears.",
  ],
  [
    "RI",
    "Rhode Island",
    "7-Day Window",
    "Your Rhode Island FFL coordinates the 7-day state window and Blue Card / CCW check smoothly.",
  ],
];

export const US_STATE_JOURNEYS: readonly UsStateJourney[] = [
  ...EXPRESS_STATES.map(([code, name]) => ({
    code,
    name,
    tier: "express" as const,
    pickupBadge: "Same-Day FFL Pickup",
    pickupHeadline: `Fast, straightforward pickup in ${name}`,
    pickupDetail: `No state waiting period in ${name}. Swing by your chosen local FFL with your photo ID for the standard background check — most buyers are out the door in 15 minutes.`,
    fflChecklist: [
      "Valid government photo ID with current address",
      "Your TNGO order confirmation number",
      "Standard 5-minute Form 4473 & instant check at your local FFL",
    ],
  })),
  ...WAITING_PERIOD_STATES.map(([code, name, pickupBadge, pickupDetail]) => ({
    code,
    name,
    tier: "waiting-period" as const,
    pickupBadge,
    pickupHeadline: `Zero-surprise ${name} FFL coordination`,
    pickupDetail,
    fflChecklist: [
      "Valid government photo ID with current address",
      "Any state safety cert or carry permit (if applicable)",
      "Your local FFL tracks the state window and alerts you when ready",
    ],
  })),
  ...PERMIT_GUIDED_STATES.map(([code, name, pickupBadge, pickupDetail]) => ({
    code,
    name,
    tier: "permit-guided" as const,
    pickupBadge,
    pickupHeadline: `Friendly ${name} local FFL handover`,
    pickupDetail,
    fflChecklist: [
      "Valid government photo ID with current address",
      `Your ${name} state permit / license card (where required)`,
      "Your chosen FFL handles the local paperwork with you at the counter",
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
  eyebrow: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  filterMode: "collection" | "query";
  filterValue: string;
  highlights: readonly string[];
};

export const SHOP_COLLECTIONS: readonly ShopCollectionDef[] = [
  {
    slug: "tngo-collabs",
    title: "TNGO Collabs",
    eyebrow: "LIMITED EDITIONS · CREATOR & BRAND DROPS",
    description:
      "Numbered custom Cerakote builds, monthly range-kit boxes, and limited collaborations engineered exclusively with TNGO partner manufacturers.",
    seoTitle: "TNGO Collabs — Custom Cerakote Drops & Monthly Kit Boxes | TNGO Store",
    seoDescription:
      "Shop limited-edition TNGO Collabs: exclusive Cerakote designs, monthly kit boxes, and creator builds. TNGO Members save automatically and earn Loyalty Points.",
    filterMode: "collection",
    filterValue: "tngo-collabs",
    highlights: [
      "Numbered small-batch Cerakote runs",
      "Curated monthly kit boxes",
      "Early access & automatic discounts for TNGO Members",
    ],
  },
  {
    slug: "firearms",
    title: "Firearms",
    eyebrow: "PRECISION RIFLES · HANDGUNS · COMPETITION BUILDS",
    description:
      "Factory-new rifles, handguns, and competition platforms from leading American and international makers — delivered seamlessly to your preferred local FFL.",
    seoTitle: "Firearms — Competition Rifles, Handguns & Custom Builds | TNGO Store",
    seoDescription:
      "Browse competition rifles, precision builds, and handguns on shop.tngo.tv with welcoming state-aware FFL delivery and TNGO Member loyalty rewards.",
    filterMode: "query",
    filterValue: "firearms",
    highlights: [
      "Welcoming, guided local FFL delivery nationwide",
      "Insured dispatch with live milestone tracking",
      "Earn TNGO Loyalty Points on every purchase",
    ],
  },
  {
    slug: "optics",
    title: "Optics & Sights",
    eyebrow: "LONG-RANGE GLASS · RED DOTS · MOUNTS",
    description:
      "First-focal-plane rifle scopes, competition red dots, thermal optics, and precision mounts — shipped direct to your door.",
    seoTitle: "Optics & Sights — Long-Range Scopes, Red Dots & Mounts | TNGO Store",
    seoDescription:
      "Shop precision rifle scopes, red dots, and mounts on TNGO Store. Direct-to-door shipping, TNGO Member pricing, and Loyalty Points on every order.",
    filterMode: "query",
    filterValue: "optics",
    highlights: [
      "Ships direct to your front door",
      "Competition-tested glass & mounts",
      "Automatic TNGO Member savings",
    ],
  },
  {
    slug: "ammunition",
    title: "Ammunition",
    eyebrow: "MATCH GRADE · RANGE · COMPETITION LOADS",
    description:
      "Consistent match-grade rifle, pistol, and competition ammunition sourced directly from trusted manufacturers.",
    seoTitle: "Ammunition — Match-Grade & Competition Loads | TNGO Store",
    seoDescription:
      "Stock up on match-grade and range ammunition on shop.tngo.tv. Fast dispatch, TNGO Member pricing, and Loyalty Points.",
    filterMode: "query",
    filterValue: "ammunition",
    highlights: [
      "Factory-fresh lot consistency",
      "Protected, discreet transit packaging",
      "Loyalty Points credited on every case",
    ],
  },
  {
    slug: "accessories",
    title: "Accessories & Range Kit",
    eyebrow: "BIPODS · SLINGS · CASES · RANGE ESSENTIALS",
    description:
      "Match-ready slings, bipods, rifle cases, electronic ear pro, magazines, and cleaning kits — everything that completes your setup.",
    seoTitle: "Accessories & Range Kit — Bipods, Cases & Gear | TNGO Store",
    seoDescription:
      "Complete your range kit with bipods, slings, cases, and competition accessories on TNGO Store. Direct-to-door delivery.",
    filterMode: "query",
    filterValue: "accessories",
    highlights: [
      "Ships direct to your door",
      "Curated for competition & field use",
      "Pairs seamlessly with TNGO Collabs",
    ],
  },
  {
    slug: "apparel",
    title: "Apparel & Gear",
    eyebrow: "TECHNICAL RANGE WEAR · TNGO MERCH",
    description:
      "Range-ready outerwear, hats, technical layers, and official TNGO gear built for long days on the line.",
    seoTitle: "Apparel & Gear — Range Wear & Official TNGO Merch | TNGO Store",
    seoDescription:
      "Shop official TNGO apparel, caps, and technical range wear on shop.tngo.tv with direct shipping and TNGO Member rewards.",
    filterMode: "query",
    filterValue: "apparel",
    highlights: [
      "Direct-to-door delivery",
      "Built for range & field comfort",
      "Member discounts + Loyalty Points",
    ],
  },
];

export function findShopCollection(slug: string): ShopCollectionDef | undefined {
  const normalized = slug.trim().toLowerCase();
  return SHOP_COLLECTIONS.find((c) => c.slug === normalized);
}
