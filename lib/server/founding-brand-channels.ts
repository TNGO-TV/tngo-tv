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

/** Approved profiles extend the original catalogue without a source change per brand. */
export async function getVerifiedFoundingBrandChannels(): Promise<VerifiedFoundingBrandChannel[]> {
  const [legacy, published] = await Promise.all([
    getLegacyBrandChannels(),
    getPublishedBrandProfiles(),
  ]);
  const profiles = new Map<string, VerifiedFoundingBrandChannel>(
    legacy.map((channel) => [channel.slug, channel]),
  );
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
  if (!launchManufacturerChannels.some((channel) => channel.slug === slug)) return null;
  return (await getLegacyBrandChannels()).find((channel) => channel.slug === slug) ?? null;
}
