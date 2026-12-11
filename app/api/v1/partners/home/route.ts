import { getD1 } from "../../../../../db";
import {
  isPartnerSlot,
  normalizePartnerDestination,
} from "../../../../../lib/domain/partner-messages";
import { apiError } from "../../../../../lib/server/request";

type LivePartnerRow = {
  id: string;
  version: number;
  slotKey: "home_after_origin" | "home_after_hunting" | "home_before_events";
  disclosureLabel: "partner_message" | "presented_by" | "tngo_house_message";
  paidPlacement: number;
  partnerName: string;
  headline: string;
  body: string;
  ctaLabel: string;
  presentationTheme: "signal" | "field" | "studio";
  desktopAssetId: string | null;
  altText: string;
  destinationUrl: string | null;
};

export async function GET(request: Request) {
  const requestedSlot = new URL(request.url).searchParams.get("slot")?.trim() ?? "";
  if (requestedSlot && !isPartnerSlot(requestedSlot)) {
    return apiError("INVALID_PARTNER_SLOT", "The requested homepage placement is not supported.");
  }

  const now = new Date().toISOString();
  const slotClause = requestedSlot ? "AND pm.slot_key = ?" : "";
  const query = getD1().prepare(`
    SELECT
      pm.id,
      pm.version,
      pm.slot_key AS slotKey,
      pm.disclosure_label AS disclosureLabel, pm.paid_placement AS paidPlacement,
      pm.partner_name AS partnerName,
      pm.headline,
      pm.body,
      pm.cta_label AS ctaLabel,
      pm.presentation_theme AS presentationTheme,
      pm.desktop_asset_id AS desktopAssetId,
      pm.alt_text AS altText,
      pm.destination_url AS destinationUrl
    FROM partner_messages pm
    LEFT JOIN media_assets ma
      ON ma.id = pm.desktop_asset_id
     AND ma.organization_id = pm.organization_id
     AND ma.kind = 'partner_banner_image'
     AND ma.status = 'ready'
    WHERE pm.organization_id = 'org_tngo'
      AND pm.status IN ('active', 'scheduled')
      AND pm.deleted_at IS NULL
      AND (pm.starts_at IS NULL OR pm.starts_at <= ?)
      AND (pm.ends_at IS NULL OR pm.ends_at > ?)
      AND (pm.desktop_asset_id IS NULL OR ma.id IS NOT NULL)
      ${slotClause}
    ORDER BY pm.slot_key, pm.position, pm.updated_at DESC, pm.id
  `);
  const result = requestedSlot
    ? await query.bind(now, now, requestedSlot).all<LivePartnerRow>()
    : await query.bind(now, now).all<LivePartnerRow>();

  const firstPerSlot = new Map<string, LivePartnerRow>();
  for (const row of result.results) {
    if (!firstPerSlot.has(row.slotKey)) firstPerSlot.set(row.slotKey, row);
  }

  const messages = [...firstPerSlot.values()].map((row) => ({
    id: row.id,
    version: Number(row.version),
    slotKey: row.slotKey,
    disclosureLabel: row.disclosureLabel,
    paidPlacement: row.paidPlacement === 1,
    partnerName: row.partnerName,
    headline: row.headline,
    body: row.body,
    ctaLabel: row.ctaLabel,
    presentationTheme: row.presentationTheme,
    assetUrl: row.desktopAssetId
      ? `/api/v1/partners/assets/${encodeURIComponent(row.desktopAssetId)}`
      : null,
    altText: row.altText,
    clickUrl: normalizePartnerDestination(row.destinationUrl)?.destinationUrl ?? null,
    trackingUrl: normalizePartnerDestination(row.destinationUrl)?.destinationUrl
      ? `/api/v1/partners/${encodeURIComponent(row.id)}/click?v=${encodeURIComponent(String(row.version))}&slot=${encodeURIComponent(row.slotKey)}`
      : null,
  }));

  return Response.json(
    { messages },
    {
      headers: {
        "cache-control": "private, no-store",
        "content-security-policy": "default-src 'none'",
      },
    },
  );
}
