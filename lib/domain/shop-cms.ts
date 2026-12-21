export type ShopCmsAnnouncement = {
  enabled: boolean;
  text: string;
  ctaLabel: string;
  ctaHref: string;
  tone: "obsidian" | "lime" | "stone";
};

export type ShopCmsHero = {
  kicker: string;
  headline: string;
  subheadline: string;
  primaryCtaLabel: string;
  primaryCtaHref: string;
  secondaryCtaLabel: string;
  secondaryCtaHref: string;
  imageUrl: string;
  imageAlt: string;
  badgeText: string;
};

export type ShopCmsDepartment = {
  id: string;
  title: string;
  subtitle: string;
  filterKey: string;
  imageUrl: string;
  enabled: boolean;
};

export type ShopCmsCollabs = {
  enabled: boolean;
  eyebrow: string;
  headline: string;
  body: string;
  tags: string[];
  imageUrl: string;
  ctaLabel: string;
  ctaHref: string;
};

export type ShopCmsFeaturedShelf = {
  enabled: boolean;
  eyebrow: string;
  title: string;
  subtitle: string;
  productSlugs: string[];
};

export type ShopCmsUpsell = {
  enabled: boolean;
  headline: string;
  subheadline: string;
  freeShippingThresholdMinor: number;
  productSlugs: string[];
};

export type ShopCmsStandard = {
  number: string;
  title: string;
  body: string;
};

export type ShopStorefrontCms = {
  announcement: ShopCmsAnnouncement;
  hero: ShopCmsHero;
  departments: ShopCmsDepartment[];
  collabs: ShopCmsCollabs;
  featuredShelf: ShopCmsFeaturedShelf;
  upsell: ShopCmsUpsell;
  standards: ShopCmsStandard[];
};

export const DEFAULT_SHOP_CMS: ShopStorefrontCms = {
  announcement: {
    enabled: true,
    text: "The TNGO Store is not taking orders yet.",
    ctaLabel: "Join TNGO",
    ctaHref: "/sign-up",
    tone: "obsidian",
  },
  hero: {
    kicker: "",
    headline: "Rifles, optics and range gear.",
    subheadline:
      "The TNGO Store will sell firearms, optics, range gear and apparel, along with short runs made with the brands on TNGO. Firearms ship to a licensed dealer near you.",
    primaryCtaLabel: "See departments",
    primaryCtaHref: "#departments",
    secondaryCtaLabel: "How buying works",
    secondaryCtaHref: "/shop/ffl-guide",
    imageUrl: "",
    imageAlt: "TNGO Store",
    badgeText: "",
  },
  departments: [
    {
      id: "dept-precision",
      title: "Precision rifles and chassis",
      subtitle: "Competition and hunting rifles",
      filterKey: "rifle",
      imageUrl: "",
      enabled: true,
    },
    {
      id: "dept-optics",
      title: "Optics",
      subtitle: "Scopes, mounts and rangefinders",
      filterKey: "optic",
      imageUrl: "",
      enabled: true,
    },
    {
      id: "dept-suppressors",
      title: "Suppressors and muzzle devices",
      subtitle: "Suppressors, brakes and mounts",
      filterKey: "suppressor",
      imageUrl: "",
      enabled: true,
    },
    {
      id: "dept-collabs",
      title: "TNGO Collabs",
      subtitle: "Short runs made with TNGO brands",
      filterKey: "tngo-collabs",
      imageUrl: "",
      enabled: true,
    },
    {
      id: "dept-range",
      title: "Range and field gear",
      subtitle: "Packs, tripods, bags and chronographs",
      filterKey: "gear",
      imageUrl: "",
      enabled: true,
    },
    {
      id: "dept-apparel",
      title: "Apparel",
      subtitle: "Range clothing and TNGO merchandise",
      filterKey: "apparel",
      imageUrl: "",
      enabled: true,
    },
  ],
  collabs: {
    enabled: true,
    eyebrow: "",
    headline: "TNGO Collabs",
    body: "Short runs we plan to make with the manufacturers on TNGO, from custom Cerakote finishes to monthly kit boxes. Nothing is on sale yet. If you build something shooters should see, talk to us about making one together.",
    tags: [],
    imageUrl: "",
    ctaLabel: "About TNGO Collabs",
    ctaHref: "#catalogue",
  },
  featuredShelf: {
    enabled: true,
    eyebrow: "",
    title: "Featured products",
    subtitle: "",
    productSlugs: [],
  },
  upsell: {
    enabled: true,
    headline: "Goes well with this",
    subheadline: "",
    freeShippingThresholdMinor: 0,
    productSlugs: [],
  },
  standards: [
    {
      number: "01",
      title: "See it on film first",
      body: "Brand channels on TNGO carry films from the companies that make the products.",
    },
    {
      number: "02",
      title: "Firearms go through a dealer",
      body: "You choose a licensed dealer. They run the background check and hand the firearm over.",
    },
    {
      number: "03",
      title: "One TNGO account",
      body: "The account you use to watch TNGO also signs you in to the store.",
    },
  ],
};

function text(value: unknown, fallback: string, max: number): string {
  if (typeof value !== "string") return fallback;
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, max);
  return cleaned || fallback;
}

function optionalText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, max);
}

function safeHref(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const v = value.trim().slice(0, 300);
  if (!v) return fallback;
  if (v.startsWith("#") || (v.startsWith("/") && !v.startsWith("//"))) return v;
  try {
    const parsed = new URL(v);
    if (parsed.protocol === "https:") return parsed.toString();
  } catch {
    return fallback;
  }
  return fallback;
}

function safeImageUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  const v = value.trim().slice(0, 400);
  if (!v) return "";
  if (v.startsWith("/") && !v.startsWith("//")) return v;
  try {
    const parsed = new URL(v);
    if (parsed.protocol === "https:") return parsed.toString();
  } catch {
    return "";
  }
  return "";
}

function slugList(value: unknown, max = 16): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const s = item
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "")
      .slice(0, 80);
    if (s && !seen.has(s)) {
      seen.add(s);
      out.push(s);
      if (out.length >= max) break;
    }
  }
  return out;
}

export function sanitizeShopCms(raw: unknown): ShopStorefrontCms {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const ann = (
    input.announcement && typeof input.announcement === "object" ? input.announcement : {}
  ) as Record<string, unknown>;
  const hero = (input.hero && typeof input.hero === "object" ? input.hero : {}) as Record<
    string,
    unknown
  >;
  const collabs = (
    input.collabs && typeof input.collabs === "object" ? input.collabs : {}
  ) as Record<string, unknown>;
  const shelf = (
    input.featuredShelf && typeof input.featuredShelf === "object" ? input.featuredShelf : {}
  ) as Record<string, unknown>;
  const upsell = (input.upsell && typeof input.upsell === "object" ? input.upsell : {}) as Record<
    string,
    unknown
  >;

  const rawDepts = Array.isArray(input.departments)
    ? input.departments
    : DEFAULT_SHOP_CMS.departments;
  const departments: ShopCmsDepartment[] = rawDepts.slice(0, 8).map((item, idx) => {
    const d = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const fb = DEFAULT_SHOP_CMS.departments[idx] ?? DEFAULT_SHOP_CMS.departments[0];
    return {
      id: text(d.id, `dept-${idx + 1}`, 48),
      title: text(d.title, fb.title, 60),
      subtitle: optionalText(d.subtitle, 100),
      filterKey: text(d.filterKey, fb.filterKey, 48).toLowerCase(),
      imageUrl: safeImageUrl(d.imageUrl),
      enabled: d.enabled !== false,
    };
  });

  const rawStandards = Array.isArray(input.standards)
    ? input.standards
    : DEFAULT_SHOP_CMS.standards;
  const standards: ShopCmsStandard[] = rawStandards.slice(0, 3).map((item, idx) => {
    const s = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const fb = DEFAULT_SHOP_CMS.standards[idx] ?? DEFAULT_SHOP_CMS.standards[0];
    return {
      number: text(s.number, `0${idx + 1}`, 6),
      title: text(s.title, fb.title, 80),
      body: text(s.body, fb.body, 220),
    };
  });

  const toneRaw = ann.tone;
  const tone: ShopCmsAnnouncement["tone"] =
    toneRaw === "lime" || toneRaw === "stone" || toneRaw === "obsidian" ? toneRaw : "obsidian";

  const thresholdRaw = Number(upsell.freeShippingThresholdMinor);
  const freeShippingThresholdMinor =
    Number.isFinite(thresholdRaw) && thresholdRaw >= 0 && thresholdRaw <= 500000
      ? Math.round(thresholdRaw)
      : DEFAULT_SHOP_CMS.upsell.freeShippingThresholdMinor;

  const rawTags = Array.isArray(collabs.tags)
    ? collabs.tags
        .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
        .map((t) => t.trim().slice(0, 36))
        .slice(0, 6)
    : DEFAULT_SHOP_CMS.collabs.tags;

  return {
    announcement: {
      enabled: ann.enabled !== false,
      text: text(ann.text, DEFAULT_SHOP_CMS.announcement.text, 180),
      ctaLabel: optionalText(ann.ctaLabel, 32),
      ctaHref: safeHref(ann.ctaHref, DEFAULT_SHOP_CMS.announcement.ctaHref),
      tone,
    },
    hero: {
      kicker: text(hero.kicker, DEFAULT_SHOP_CMS.hero.kicker, 90),
      headline: text(hero.headline, DEFAULT_SHOP_CMS.hero.headline, 120),
      subheadline: text(hero.subheadline, DEFAULT_SHOP_CMS.hero.subheadline, 320),
      primaryCtaLabel: text(hero.primaryCtaLabel, DEFAULT_SHOP_CMS.hero.primaryCtaLabel, 40),
      primaryCtaHref: safeHref(hero.primaryCtaHref, DEFAULT_SHOP_CMS.hero.primaryCtaHref),
      secondaryCtaLabel: optionalText(hero.secondaryCtaLabel, 40),
      secondaryCtaHref: safeHref(hero.secondaryCtaHref, DEFAULT_SHOP_CMS.hero.secondaryCtaHref),
      imageUrl: safeImageUrl(hero.imageUrl),
      imageAlt: text(hero.imageAlt, DEFAULT_SHOP_CMS.hero.imageAlt, 160),
      badgeText: optionalText(hero.badgeText, 48),
    },
    departments: departments.length > 0 ? departments : DEFAULT_SHOP_CMS.departments,
    collabs: {
      enabled: collabs.enabled !== false,
      eyebrow: text(collabs.eyebrow, DEFAULT_SHOP_CMS.collabs.eyebrow, 80),
      headline: text(collabs.headline, DEFAULT_SHOP_CMS.collabs.headline, 120),
      body: text(collabs.body, DEFAULT_SHOP_CMS.collabs.body, 360),
      tags: rawTags.length > 0 ? rawTags : DEFAULT_SHOP_CMS.collabs.tags,
      imageUrl: safeImageUrl(collabs.imageUrl),
      ctaLabel: text(collabs.ctaLabel, DEFAULT_SHOP_CMS.collabs.ctaLabel, 40),
      ctaHref: safeHref(collabs.ctaHref, DEFAULT_SHOP_CMS.collabs.ctaHref),
    },
    featuredShelf: {
      enabled: shelf.enabled !== false,
      eyebrow: text(shelf.eyebrow, DEFAULT_SHOP_CMS.featuredShelf.eyebrow, 60),
      title: text(shelf.title, DEFAULT_SHOP_CMS.featuredShelf.title, 90),
      subtitle: optionalText(shelf.subtitle, 180),
      productSlugs: slugList(shelf.productSlugs, 12),
    },
    upsell: {
      enabled: upsell.enabled !== false,
      headline: text(upsell.headline, DEFAULT_SHOP_CMS.upsell.headline, 80),
      subheadline: optionalText(upsell.subheadline, 180),
      freeShippingThresholdMinor,
      productSlugs: slugList(upsell.productSlugs, 8),
    },
    standards: standards.length === 3 ? standards : DEFAULT_SHOP_CMS.standards,
  };
}
