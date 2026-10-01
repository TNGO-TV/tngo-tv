import { getD1 } from "../../db";
import { launchManufacturerChannels } from "../domain/manufacturer-channels";

export type VerifiedFoundingBrandChannel = {
  id: string;
  slug: string;
  name: string;
  description: string;
  verificationStatus: "verified";
  publishingStatus: "active";
  officialChannelDisclosure: string;
  relationshipDisclosure: string;
  channelPath: string;
  hero: {
    image: string;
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

export async function getVerifiedFoundingBrandChannels() {
  const slugs = launchManufacturerChannels.map((channel) => channel.slug);
  if (slugs.length === 0) return [];
  const rows = await getD1()
    .prepare(`
      SELECT c.id, c.slug, c.name, c.description,
             c.verification_status AS verificationStatus,
             c.publishing_status AS publishingStatus,
             (
               SELECT disclosure_text
               FROM channel_relationship_disclosures crd
               WHERE crd.channel_id = c.id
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
        AND c.slug IN (${slugs.map(() => "?").join(", ")})
    `)
    .bind(...slugs)
    .all<ChannelRow>();

  const rowsBySlug = new Map(rows.results.map((row) => [row.slug, row]));

  return launchManufacturerChannels.flatMap((configured) => {
    const row = rowsBySlug.get(configured.slug);
    if (!row || row.officialChannelDisclosure !== configured.officialChannelDisclosure) {
      return [];
    }

    return [{
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      verificationStatus: "verified" as const,
      publishingStatus: "active" as const,
      officialChannelDisclosure: row.officialChannelDisclosure,
      relationshipDisclosure: configured.relationshipDisclosure,
      channelPath: configured.channelPath,
      hero: configured.hero,
      contact: configured.contact,
      logo: configured.logo,
    } satisfies VerifiedFoundingBrandChannel];
  });
}
