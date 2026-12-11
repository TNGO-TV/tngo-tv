export type OwnerPartnerMessageRow = {
  id: string;
  internalName: string;
  paidPlacement: number;
  partnerName: string;
  disclosureLabel: "partner_message" | "presented_by" | "tngo_house_message";
  headline: string;
  body: string;
  ctaLabel: string;
  desktopAssetId: string | null;
  assetFilename: string | null;
  altText: string;
  destinationUrl: string | null;
  destinationHost: string | null;
  slotKey: "home_after_origin" | "home_after_hunting" | "home_before_events";
  position: number;
  presentationTheme: "signal" | "field" | "studio";
  status: "draft" | "scheduled" | "active" | "paused" | "archived" | "deleted";
  startsAt: string | null;
  endsAt: string | null;
  version: number;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
  impressions: number;
  clicks: number;
};

export const ownerPartnerMessageSelect = `
  SELECT
    pm.id,
    pm.internal_name AS internalName,
    pm.partner_name AS partnerName,
    pm.disclosure_label AS disclosureLabel, pm.paid_placement AS paidPlacement,
    pm.headline,
    pm.body,
    pm.cta_label AS ctaLabel,
    pm.desktop_asset_id AS desktopAssetId,
    ma.filename AS assetFilename,
    pm.alt_text AS altText,
    pm.destination_url AS destinationUrl,
    pm.destination_host AS destinationHost,
    pm.slot_key AS slotKey,
    pm.position,
    pm.presentation_theme AS presentationTheme,
    pm.status,
    pm.starts_at AS startsAt,
    pm.ends_at AS endsAt,
    pm.version,
    pm.created_by AS createdBy,
    pm.updated_by AS updatedBy,
    pm.created_at AS createdAt,
    pm.updated_at AS updatedAt,
    (SELECT COUNT(*) FROM partner_events pe
      WHERE pe.message_id = pm.id AND pe.event_type = 'impression') AS impressions,
    (SELECT COUNT(*) FROM partner_events pe
      WHERE pe.message_id = pm.id AND pe.event_type = 'click') AS clicks
  FROM partner_messages pm
  LEFT JOIN media_assets ma
    ON ma.id = pm.desktop_asset_id AND ma.organization_id = pm.organization_id
`;

export function ownerPartnerMessage(row: OwnerPartnerMessageRow) {
  return {
    ...row,
    position: Number(row.position),
    version: Number(row.version),
    impressions: Number(row.impressions),
    clicks: Number(row.clicks),
    assetUrl: row.desktopAssetId
      ? `/api/studio/partner-assets/${encodeURIComponent(row.desktopAssetId)}`
      : null,
  };
}
