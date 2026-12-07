import { academyBannerSlots } from "../domain/academy-layout";
import { getD1 } from "../../db";
import { AcademyStudioInputError } from "./academy-studio";
export type AcademyBannerRow = {
  slot: string;
  asset_id: string;
  headline: string;
  alt_text: string;
  destination: string;
  rights_owner: string;
  status: string;
  version: number;
};
export function validBannerSlot(slot: string) {
  return academyBannerSlots.some((s) => s.id === slot);
}
export function bannerInput(input: Record<string, unknown>) {
  const slot = String(input.slot ?? ""),
    assetId = String(input.assetId ?? ""),
    headline = String(input.headline ?? "").trim(),
    altText = String(input.altText ?? "").trim(),
    rightsOwner = String(input.rightsOwner ?? "").trim(),
    destination = String(input.destination ?? "").trim(),
    status = String(input.status ?? "draft"),
    version = Number(input.expectedVersion);
  let validDestination =
    !destination || (/^\/(?!\/)/.test(destination) && !/[\\\s]/.test(destination));
  try {
    const url = new URL(destination);
    validDestination = url.protocol === "https:" && !url.username && !url.password;
  } catch {
    /* Relative internal paths are allowed. */
  }
  if (
    !validBannerSlot(slot) ||
    !/^asset_partner_[a-f0-9]{32}$/.test(assetId) ||
    headline.length < 2 ||
    headline.length > 140 ||
    altText.length < 2 ||
    altText.length > 240 ||
    rightsOwner.length < 2 ||
    rightsOwner.length > 240 ||
    destination.length > 1000 ||
    !validDestination ||
    !["draft", "active", "paused"].includes(status) ||
    !Number.isInteger(version) ||
    version < 0 ||
    input.rightsConfirmed !== true ||
    (status === "active" && input.publishConfirmed !== true)
  )
    throw new AcademyStudioInputError(
      "BANNER_INPUT_INVALID",
      "Choose a banner slot, owned artwork, description and rights. Publishing requires explicit confirmation.",
      400,
    );
  return { slot, assetId, headline, altText, rightsOwner, destination, status, version };
}
export async function saveAcademyBanner(input: Record<string, unknown>, actor: string) {
  const b = bannerInput(input),
    db = getD1();
  const asset = await db
    .prepare(
      "SELECT id FROM media_assets WHERE id=? AND organization_id='org_tngo' AND kind='partner_banner_image' AND status='ready' AND storage_key IS NOT NULL",
    )
    .bind(b.assetId)
    .first();
  if (!asset)
    throw new AcademyStudioInputError(
      "BANNER_ASSET_INVALID",
      "Upload banner artwork to this workspace first.",
      400,
    );
  const row = await db
    .prepare(
      `INSERT INTO academy_banners (slot,organization_id,asset_id,headline,alt_text,destination,rights_owner,status,version,updated_by)
 SELECT ?,'org_tngo',?,?,?,?,?,?,1,? WHERE ?=0
 ON CONFLICT(slot) DO NOTHING RETURNING *`,
    )
    .bind(
      b.slot,
      b.assetId,
      b.headline,
      b.altText,
      b.destination,
      b.rightsOwner,
      b.status,
      actor,
      b.version,
    )
    .first<AcademyBannerRow>();
  const saved =
    row ??
    (b.version > 0
      ? await db
          .prepare(
            `UPDATE academy_banners SET asset_id=?,headline=?,alt_text=?,destination=?,rights_owner=?,status=?,version=version+1,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE slot=? AND organization_id='org_tngo' AND version=? RETURNING *`,
          )
          .bind(
            b.assetId,
            b.headline,
            b.altText,
            b.destination,
            b.rightsOwner,
            b.status,
            actor,
            b.slot,
            b.version,
          )
          .first<AcademyBannerRow>()
      : null);
  if (!saved)
    throw new AcademyStudioInputError(
      "BANNER_VERSION_CONFLICT",
      "This banner changed. Reload before saving.",
      409,
    );
  return saved;
}

export type PublicAcademyBanner = {
  slot: string;
  headline: string;
  altText: string;
  destination: string;
  imageUrl: string;
};

export async function listActiveAcademyBanners(): Promise<PublicAcademyBanner[]> {
  const result = await getD1()
    .prepare(
      `SELECT b.slot, b.headline, b.alt_text AS altText, b.destination, b.version
       FROM academy_banners b
       JOIN media_assets a
         ON a.id = b.asset_id
        AND a.organization_id = b.organization_id
       WHERE b.organization_id = 'org_tngo'
         AND b.status = 'active'
         AND a.status = 'ready'
         AND a.kind = 'partner_banner_image'
       ORDER BY b.slot ASC`,
    )
    .all<{
      slot: string;
      headline: string;
      altText: string;
      destination: string;
      version: number;
    }>();
  return result.results.map((row) => ({
    slot: row.slot,
    headline: row.headline,
    altText: row.altText,
    destination: row.destination,
    imageUrl: `/api/academy/banners/${encodeURIComponent(row.slot)}?image=1&v=${row.version}`,
  }));
}
