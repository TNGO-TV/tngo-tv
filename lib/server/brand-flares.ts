import { getD1 } from "../../db";
import { sha256Hex } from "./crypto";
import { isVettedBusiness } from "../domain/vetted-publish";

export type FlareCounts = { hit: number; miss: number; bunker: number; flip: number };
export type PublicFlare = { id: string; body: string; alt: string; imagePath: string; width: number; height: number; counts: FlareCounts };

type FlareRow = { id: string; body: string; alt: string; width: number; height: number; hit: number; miss: number; bunker: number; flip: number };

const kinds = ["hit", "miss", "bunker", "flip"] as const;
export type FlareReaction = (typeof kinds)[number];

export function flareImagePath(slug: string, id: string) {
  return `/api/v1/channels/${encodeURIComponent(slug)}/flares/${encodeURIComponent(id)}/image`;
}

export async function listPublicFlares(slug: string): Promise<PublicFlare[]> {
  const rows = await getD1().prepare(`
    SELECT flare.id, flare.body, flare.image_alt AS alt, flare.image_width AS width, flare.image_height AS height,
      (SELECT COUNT(*) FROM brand_flare_reactions reaction WHERE reaction.flare_id = flare.id AND reaction.kind = 'hit') AS hit,
      (SELECT COUNT(*) FROM brand_flare_reactions reaction WHERE reaction.flare_id = flare.id AND reaction.kind = 'miss') AS miss,
      (SELECT COUNT(*) FROM brand_flare_reactions reaction WHERE reaction.flare_id = flare.id AND reaction.kind = 'bunker') AS bunker,
      (SELECT COUNT(*) FROM brand_flare_reactions reaction WHERE reaction.flare_id = flare.id AND reaction.kind = 'flip') AS flip
    FROM brand_flares flare
    JOIN channels channel ON channel.id = flare.channel_id AND channel.organization_id = flare.organization_id
    WHERE channel.organization_id = 'org_tngo' AND channel.slug = ?
      AND channel.verification_status = 'verified' AND channel.publishing_status = 'active'
      AND flare.status = 'live'
    ORDER BY flare.created_at DESC, flare.id DESC
    LIMIT 24
  `).bind(slug).all<FlareRow>();
  return (rows.results ?? []).map((row) => ({
    id: row.id,
    body: row.body,
    alt: row.alt,
    width: row.width,
    height: row.height,
    imagePath: flareImagePath(slug, row.id),
    counts: { hit: Number(row.hit), miss: Number(row.miss), bunker: Number(row.bunker), flip: Number(row.flip) },
  }));
}

export async function flareImage(slug: string, id: string) {
  return getD1().prepare(`
    SELECT flare.image_key AS imageKey
    FROM brand_flares flare
    JOIN channels channel ON channel.id = flare.channel_id AND channel.organization_id = flare.organization_id
    WHERE flare.id = ? AND channel.slug = ? AND flare.organization_id = 'org_tngo' AND flare.status = 'live'
      AND channel.verification_status = 'verified' AND channel.publishing_status = 'active'
    LIMIT 1
  `).bind(id, slug).first<{ imageKey: string }>();
}

export async function recordFlareReaction(slug: string, id: string, kind: string, actorKey: string) {
  if (!kinds.includes(kind as FlareReaction) || !/^[A-Za-z0-9_-]{16,80}$/.test(actorKey)) return null;
  const actorHash = await sha256Hex(actorKey);
  const db = getD1();
  const flare = await db.prepare(`
    SELECT flare.id FROM brand_flares flare
    JOIN channels channel ON channel.id = flare.channel_id AND channel.organization_id = flare.organization_id
    WHERE flare.id = ? AND channel.slug = ? AND flare.status = 'live' AND flare.organization_id = 'org_tngo'
    LIMIT 1
  `).bind(id, slug).first<{ id: string }>();
  if (!flare) return null;
  const now = new Date().toISOString();
  const statements = [];
  if (kind === "hit" || kind === "miss") {
    statements.push(db.prepare("DELETE FROM brand_flare_reactions WHERE flare_id = ? AND actor_hash = ? AND kind = ?")
      .bind(id, actorHash, kind === "hit" ? "miss" : "hit"));
  }
  statements.push(db.prepare(`
    INSERT INTO brand_flare_reactions (flare_id, actor_hash, kind, created_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT (flare_id, actor_hash, kind) DO NOTHING
  `).bind(id, actorHash, kind, now));
  await db.batch(statements);
  const counts = await db.prepare(`
    SELECT
      SUM(CASE WHEN kind = 'hit' THEN 1 ELSE 0 END) AS hit,
      SUM(CASE WHEN kind = 'miss' THEN 1 ELSE 0 END) AS miss,
      SUM(CASE WHEN kind = 'bunker' THEN 1 ELSE 0 END) AS bunker,
      SUM(CASE WHEN kind = 'flip' THEN 1 ELSE 0 END) AS flip
    FROM brand_flare_reactions WHERE flare_id = ?
  `).bind(id).first<FlareCounts>();
  const mineRows = await db.prepare("SELECT kind FROM brand_flare_reactions WHERE flare_id = ? AND actor_hash = ?")
    .bind(id, actorHash).all<{ kind: string }>();
  return {
    counts: { hit: Number(counts?.hit ?? 0), miss: Number(counts?.miss ?? 0), bunker: Number(counts?.bunker ?? 0), flip: Number(counts?.flip ?? 0) },
    mine: (mineRows.results ?? []).map((row) => row.kind),
  };
}

export function vettedFlareChannel(channel: { channelType?: string | null; verificationStatus?: string | null; publishingStatus?: string | null }) {
  return isVettedBusiness(channel);
}
