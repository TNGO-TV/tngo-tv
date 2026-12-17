import { getD1 } from "../../db";
import { launchManufacturerChannels } from "../domain/manufacturer-channels";
import { getPublishedBrandProfile, getPublishedBrandProfiles } from "./brand-public-profiles";

export type VerifiedFoundingBrandChannel = {
  id: string;
  slug: string;
  name: string;
  description: string;
  socialLinks?: ReadonlyArray<{
    provider: string;
    label: string;
    profileUrl: string;
    handle: string;
  }>;
  featuredVideoIds?: readonly string[];
  userExperienceVideoIds?: readonly string[];
  updates?: ReadonlyArray<{ title: string; description: string; url: string; kind: string }>;
  websiteUrl?: string;
  /** Header buttons: Buy Now, Catalogue, Product Manuals, in that order. */
  shopLinks?: ReadonlyArray<{ label: string; href: string }>;
  verificationStatus: "verified";
  publishingStatus: "active";
  officialChannelDisclosure: string;
  relationshipDisclosure: string;
  channelPath: string;
  hero: {
    image: string;
    mobileImage?: string;
    alt: string;
    position: string;
  };
  contact: {
    officialUrl: string;
    recipients: ReadonlyArray<{
      id: string;
      label: string;
      email: string;
    }>;
  };
  logo: {
    hero: string;
    card: string;
    compact: string;
    alt: string;
    surface: "light" | "dark";
    dark?: string;
    light?: string;
  };
};

type ChannelRow = {
  id: string;
  slug: string;
  name: string;
  description: string;
  verificationStatus: string;
  publishingStatus: string;
  officialChannelDisclosure: string | null;
};

async function getLegacyBrandChannels() {
  const slugs = launchManufacturerChannels.map((channel) => channel.slug);
  if (slugs.length === 0) return [];
  const rows = await getD1()
    .prepare(
      `
      SELECT c.id, c.slug, c.name, c.description,
             c.verification_status AS verificationStatus,
             c.publishing_status AS publishingStatus,
             (
               SELECT disclosure_text
               FROM channel_relationship_disclosures crd
               WHERE crd.channel_id = c.id
                 AND crd.organization_id = c.organization_id
                 AND crd.disclosure_kind = 'official_channel_authorship'
                 AND crd.status = 'active'
               ORDER BY crd.version DESC
               LIMIT 1
             ) AS officialChannelDisclosure
      FROM channels c
      WHERE c.organization_id = 'org_tngo'
        AND c.channel_type = 'manufacturer'
        AND c.verification_status = 'verified'
        AND c.publishing_status = 'active'
        AND NOT EXISTS (SELECT 1 FROM channel_public_profiles p
          WHERE p.channel_id = c.id AND p.organization_id = c.organization_id
            AND (p.published_json IS NOT NULL OR p.status = 'withdrawn'))
        AND c.slug IN (${slugs.map(() => "?").join(", ")})
    `,
    )
    .bind(...slugs)
    .all<ChannelRow>();

  const rowsBySlug = new Map(rows.results.map((row) => [row.slug, row]));

  return launchManufacturerChannels.flatMap((configured) => {
    const row = rowsBySlug.get(configured.slug);
    if (!row || row.officialChannelDisclosure !== configured.officialChannelDisclosure) {
      return [];
    }

    return [
      {
        id: row.id,
        slug: row.slug,
        name: row.name,
        description: configured.description,
        socialLinks: "socialLinks" in configured ? configured.socialLinks : undefined,
        featuredVideoIds:
          "featuredVideoIds" in configured ? configured.featuredVideoIds : undefined,
        verificationStatus: "verified" as const,
        publishingStatus: "active" as const,
        officialChannelDisclosure: row.officialChannelDisclosure,
        relationshipDisclosure: configured.relationshipDisclosure,
        channelPath: configured.channelPath,
        hero: configured.hero,
        contact: configured.contact,
        logo: configured.logo,
      } satisfies VerifiedFoundingBrandChannel,
    ];
  });
}

type PublishedBrandPackRow = {
  id: string;
  slug: string;
  brandName: string;
  tagline: string | null;
  about: string | null;
  websiteUrl: string | null;
  storeUrl: string | null;
  socialLinksJson: string;
  bannerKey: string | null;
  logoKey: string | null;
  markKey: string | null;
  channelId: string | null;
  disclosureText: string | null;
};

function packAssetUrl(
  packId: string,
  slot: "banner" | "logo" | "mark",
  key: string | null,
): string {
  if (!key) return "";
  return key.startsWith("/")
    ? key
    : `/api/studio/brand-packs/${encodeURIComponent(packId)}/media/${slot}`;
}

function projectPublishedBrandPack(row: PublishedBrandPackRow): VerifiedFoundingBrandChannel {
  let socialLinks: Array<{ provider: string; label: string; profileUrl: string; handle: string }> =
    [];
  try {
    const parsed = JSON.parse(row.socialLinksJson) as Array<{ label?: string; url?: string }>;
    if (Array.isArray(parsed)) {
      socialLinks = parsed
        .filter((s) => typeof s?.url === "string" && /^https?:\/\//i.test(s.url))
        .map((s) => ({
          provider: String(s.label || "website").toLowerCase(),
          label: String(s.label || "Website"),
          profileUrl: String(s.url),
          handle: "",
        }));
    }
  } catch {
    socialLinks = [];
  }
  const logoUrl = packAssetUrl(row.id, "logo", row.logoKey);
  const markUrl = packAssetUrl(row.id, "mark", row.markKey || row.logoKey);
  const heroUrl = packAssetUrl(row.id, "banner", row.bannerKey);
  const shopLinks: Array<{ label: string; href: string }> = [];
  if (row.storeUrl) shopLinks.push({ label: "Buy Now", href: row.storeUrl });
  if (row.websiteUrl) shopLinks.push({ label: "Official Website", href: row.websiteUrl });
  return {
    id: row.channelId ?? `channel_pack_${row.slug}`,
    slug: row.slug,
    name: row.brandName,
    description:
      row.about?.trim() || row.tagline?.trim() || `${row.brandName} official channel on TNGO.TV.`,
    socialLinks: socialLinks.length > 0 ? socialLinks : undefined,
    websiteUrl: row.websiteUrl ?? undefined,
    shopLinks: shopLinks.length > 0 ? shopLinks : undefined,
    verificationStatus: "verified",
    publishingStatus: "active",
    officialChannelDisclosure:
      row.disclosureText?.trim() || `Official ${row.brandName} manufacturer channel on TNGO.TV.`,
    relationshipDisclosure: "",
    channelPath: `/brands/${encodeURIComponent(row.slug)}`,
    hero: {
      image: heroUrl,
      alt: `${row.brandName} on TNGO.TV`,
      position: "center",
    },
    contact: {
      officialUrl: row.websiteUrl || `https://tngo.tv/brands/${encodeURIComponent(row.slug)}`,
      recipients: [],
    },
    logo: {
      hero: logoUrl,
      card: logoUrl,
      compact: markUrl,
      alt: row.brandName,
      surface: "dark",
    },
  };
}

async function getPublishedOnboardingPackChannels(
  slug?: string,
): Promise<VerifiedFoundingBrandChannel[]> {
  try {
    const query = `
      SELECT p.id, p.slug, p.brand_name AS brandName, p.tagline, p.about,
             p.website_url AS websiteUrl, p.store_url AS storeUrl,
             p.social_links_json AS socialLinksJson,
             p.banner_key AS bannerKey, p.logo_key AS logoKey, p.mark_key AS markKey,
             c.id AS channelId,
             (
               SELECT crd.disclosure_text
               FROM channel_relationship_disclosures crd
               WHERE crd.channel_id = c.id
                 AND crd.organization_id = 'org_tngo'
                 AND crd.disclosure_kind = 'official_channel_authorship'
                 AND crd.status = 'active'
               ORDER BY crd.version DESC
               LIMIT 1
             ) AS disclosureText
      FROM brand_onboarding_packs p
      LEFT JOIN channels c
        ON c.organization_id = 'org_tngo'
       AND c.channel_type = 'manufacturer'
       AND c.slug = p.slug
      WHERE p.status = 'published'
        AND p.banner_key IS NOT NULL
        AND p.logo_key IS NOT NULL
        ${slug ? "AND p.slug = ?" : ""}
      ORDER BY p.brand_name ASC
      LIMIT 100
    `;
    const stmt = getD1().prepare(query);
    const result = await (slug ? stmt.bind(slug) : stmt).all<PublishedBrandPackRow>();
    return (result.results ?? []).map(projectPublishedBrandPack);
  } catch {
    return [];
  }
}

/** Approved profiles extend the original catalogue without a source change per brand. */
export async function getVerifiedFoundingBrandChannels(): Promise<VerifiedFoundingBrandChannel[]> {
  const [legacy, published, packs] = await Promise.all([
    getLegacyBrandChannels(),
    getPublishedBrandProfiles(),
    launchManufacturerChannels.length === 0
      ? getPublishedOnboardingPackChannels()
      : Promise.resolve([]),
  ]);
  const profiles = new Map<string, VerifiedFoundingBrandChannel>(
    legacy.map((channel) => [channel.slug, channel]),
  );
  for (const channel of packs) profiles.set(channel.slug, channel);
  for (const channel of published) profiles.set(channel.slug, channel);
  const founding = launchManufacturerChannels.flatMap(({ slug }) => {
    const channel = profiles.get(slug);
    profiles.delete(slug);
    return channel ? [channel] : [];
  });
  return [...founding, ...profiles.values()];
}

/** Server-only: recipient addresses must be projected to labels before client rendering. */
export async function getVerifiedBrandChannel(
  slug: string,
): Promise<VerifiedFoundingBrandChannel | null> {
  const published = await getPublishedBrandProfile(slug);
  if (published) return published;
  const pack = (await getPublishedOnboardingPackChannels(slug))[0];
  if (pack) return pack;
  if (!launchManufacturerChannels.some((channel) => channel.slug === slug)) return null;
  return (await getLegacyBrandChannels()).find((channel) => channel.slug === slug) ?? null;
}
