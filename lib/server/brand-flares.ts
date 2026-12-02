import { getD1 } from "../../db";
import { sha256Hex } from "./crypto";
import { isVettedBusiness } from "../domain/vetted-publish";
import { packagedImageSet, staticFlarePath } from "../domain/brand-presentation";

export type FlareCounts = { hit: number; miss: number; bunker: number; flip: number };
export type PublicFlare = {
  id: string;
  body: string;
  alt: string;
  imagePath: string;
  /** Smaller copies, for a Flare photo packaged with the site (packagedImageSet). */
  srcSet?: string;
  width: number;
  height: number;
  counts: FlareCounts;
};

type FlareRow = {
  id: string;
  body: string;
  alt: string;
  imageKey: string;
  width: number;
  height: number;
  hit: number;
  miss: number;
  bunker: number;
  flip: number;
};

const kinds = ["hit", "miss", "bunker", "flip"] as const;
export type FlareReaction = (typeof kinds)[number];
export const FLARE_VISITOR_COOKIE = "tngo_flare_visitor";
/** New server-issued keys allowed for one network address in a day. */
export const FLARE_VISITORS_PER_DAY = 8;
/** New reaction rows one issued visitor can add in an hour. */
export const FLARE_REACTIONS_PER_HOUR = 48;

export function readFlareVisitorCookie(request: Request) {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name !== FLARE_VISITOR_COOKIE) continue;
    const value = rest.join("=").trim();
    return /^[a-f0-9]{32}$/.test(value) ? value : "";
  }
  return "";
}

export async function flareVisitorIpHash(request: Request) {
  const ip = (request.headers.get("cf-connecting-ip") ?? "").trim().slice(0, 64) || "unavailable";
  return sha256Hex(`tngo-flare-visitor\n${ip}`);
}

function flareVisitorCookie(id: string, request: Request) {
  const secure = new URL(request.url).protocol === "https:";
  return `${FLARE_VISITOR_COOKIE}=${id}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

function randomVisitorId() {
  return [...crypto.getRandomValues(new Uint8Array(16))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** The visitor key already issued for this browser and network address. A key the browser invents does not count. */
export async function flareVisitorFromRequest(request: Request) {
  const id = readFlareVisitorCookie(request);
  if (!id) return "";
  const ipHash = await flareVisitorIpHash(request);
  const row = await getD1()
    .prepare("SELECT id FROM brand_flare_visitors WHERE id = ? AND ip_hash = ?")
    .bind(id, ipHash)
    .first<{ id: string }>();
  return row?.id ?? "";
}

/** Issues one HttpOnly visitor key, or keeps the key this browser was already given. */
export async function issueFlareVisitor(request: Request) {
  const db = getD1();
  const current = await flareVisitorFromRequest(request);
  if (current) return { id: current, setCookie: null as string | null };
  const ipHash = await flareVisitorIpHash(request);
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const count = await db
    .prepare("SELECT COUNT(*) AS n FROM brand_flare_visitors WHERE ip_hash = ? AND created_at >= ?")
    .bind(ipHash, since)
    .first<{ n: number }>();
  if (Number(count?.n ?? 0) >= FLARE_VISITORS_PER_DAY)
    return { id: null as string | null, setCookie: null as string | null };
  const id = randomVisitorId();
  await db
    .prepare("INSERT INTO brand_flare_visitors (id, ip_hash, created_at) VALUES (?, ?, ?)")
    .bind(id, ipHash, new Date().toISOString())
    .run();
  return { id, setCookie: flareVisitorCookie(id, request) };
}

export function flareImagePath(slug: string, id: string) {
  return `/api/v1/channels/${encodeURIComponent(slug)}/flares/${encodeURIComponent(id)}/image`;
}

/** A Flare photo packaged with the site is drawn from its own file and smaller copies; any other
 * Flare photo from its image route. */
export function publicFlareImage(slug: string, id: string, imageKey: string) {
  const packaged = staticFlarePath(imageKey);
  const srcSet = packagedImageSet(packaged);
  return packaged && srcSet
    ? { imagePath: packaged, srcSet }
    : { imagePath: flareImagePath(slug, id) };
}

export async function listPublicFlares(
  slug: string,
  options: { all?: boolean; id?: string } = {},
): Promise<PublicFlare[]> {
  const parameters = options.id ? [slug, options.id] : [slug];
  const rows = await getD1()
    .prepare(
      `
    SELECT flare.id, flare.body, flare.image_alt AS alt, flare.image_key AS imageKey, flare.image_width AS width, flare.image_height AS height,
      (SELECT COUNT(*) FROM brand_flare_reactions reaction WHERE reaction.flare_id = flare.id AND reaction.kind = 'hit') AS hit,
      (SELECT COUNT(*) FROM brand_flare_reactions reaction WHERE reaction.flare_id = flare.id AND reaction.kind = 'miss') AS miss,
      (SELECT COUNT(*) FROM brand_flare_reactions reaction WHERE reaction.flare_id = flare.id AND reaction.kind = 'bunker') AS bunker,
      (SELECT COUNT(*) FROM brand_flare_reactions reaction WHERE reaction.flare_id = flare.id AND reaction.kind = 'flip') AS flip
    FROM brand_flares flare
    JOIN channels channel ON channel.id = flare.channel_id AND channel.organization_id = flare.organization_id
    WHERE channel.organization_id = 'org_tngo' AND channel.slug = ?
      AND channel.verification_status = 'verified' AND channel.publishing_status = 'active'
      AND flare.status = 'live' AND flare.image_width = 1080 AND flare.image_height = 1350
      ${options.id ? "AND flare.id = ?" : ""}
    ORDER BY ${options.all ? "" : "flare.sort_order ASC,"} flare.created_at DESC, flare.id DESC
    ${options.all ? "" : "LIMIT 24"}
  `,
    )
    .bind(...parameters)
    .all<FlareRow>();
  return (rows.results ?? []).map((row) => ({
    id: row.id,
    body: row.body,
    alt: row.alt,
    width: row.width,
    height: row.height,
    ...publicFlareImage(slug, row.id, row.imageKey),
    counts: {
      hit: Number(row.hit),
      miss: Number(row.miss),
      bunker: Number(row.bunker),
      flip: Number(row.flip),
    },
  }));
}

export async function creatorDirectoryFlares(slugs: string[]) {
  if (!slugs.length) return [];
  const rows = await getD1()
    .prepare(
      `SELECT f.id, c.slug, f.image_alt AS alt FROM brand_flares f JOIN channels c
    ON c.id=f.channel_id AND c.organization_id=f.organization_id
    WHERE c.organization_id='org_tngo' AND c.channel_type='creator' AND c.verification_status='verified'
    AND c.publishing_status='active' AND f.status='live' AND c.slug IN (SELECT value FROM json_each(?))
    AND f.image_width = 1080 AND f.image_height = 1350
    ORDER BY f.sort_order, f.created_at DESC, f.id DESC LIMIT 12`,
    )
    .bind(JSON.stringify(slugs))
    .all<{ id: string; slug: string; alt: string }>();
  return rows.results.map((row) => ({ ...row, imagePath: flareImagePath(row.slug, row.id) }));
}

export async function flareImage(slug: string, id: string) {
  return getD1()
    .prepare(
      `
    SELECT flare.image_key AS imageKey
    FROM brand_flares flare
    JOIN channels channel ON channel.id = flare.channel_id AND channel.organization_id = flare.organization_id
    WHERE flare.id = ? AND channel.slug = ? AND flare.organization_id = 'org_tngo' AND flare.status = 'live' AND flare.image_width = 1080 AND flare.image_height = 1350
      AND channel.verification_status = 'verified' AND channel.publishing_status = 'active'
    LIMIT 1
  `,
    )
    .bind(id, slug)
    .first<{ imageKey: string }>();
}

export async function recordFlareReaction(
  slug: string,
  id: string,
  kind: string,
  visitorId: string,
) {
  if (!kinds.includes(kind as FlareReaction) || !/^[a-f0-9]{32}$/.test(visitorId)) return null;
  const actorHash = await sha256Hex(visitorId);
  const db = getD1();
  const issued = await db
    .prepare("SELECT id FROM brand_flare_visitors WHERE id = ?")
    .bind(visitorId)
    .first<{ id: string }>();
  if (!issued) return null;
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const recent = await db
    .prepare(
      "SELECT COUNT(*) AS n FROM brand_flare_reactions WHERE actor_hash = ? AND created_at >= ?",
    )
    .bind(actorHash, since)
    .first<{ n: number }>();
  if (Number(recent?.n ?? 0) >= FLARE_REACTIONS_PER_HOUR) return { limited: true as const };
  const flare = await db
    .prepare(
      `
    SELECT flare.id FROM brand_flares flare
    JOIN channels channel ON channel.id = flare.channel_id AND channel.organization_id = flare.organization_id
    WHERE flare.id = ? AND channel.slug = ? AND flare.status = 'live' AND flare.image_width = 1080 AND flare.image_height = 1350 AND flare.organization_id = 'org_tngo'
    LIMIT 1
  `,
    )
    .bind(id, slug)
    .first<{ id: string }>();
  if (!flare) return null;
  const now = new Date().toISOString();
  const statements = [];
  if (kind === "hit" || kind === "miss") {
    statements.push(
      db
        .prepare(
          "DELETE FROM brand_flare_reactions WHERE flare_id = ? AND actor_hash = ? AND kind = ?",
        )
        .bind(id, actorHash, kind === "hit" ? "miss" : "hit"),
    );
  }
  statements.push(
    db
      .prepare(
        `
    INSERT INTO brand_flare_reactions (flare_id, actor_hash, kind, created_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT (flare_id, actor_hash, kind) DO NOTHING
  `,
      )
      .bind(id, actorHash, kind, now),
  );
  await db.batch(statements);
  const counts = await db
    .prepare(
      `
    SELECT
      SUM(CASE WHEN kind = 'hit' THEN 1 ELSE 0 END) AS hit,
      SUM(CASE WHEN kind = 'miss' THEN 1 ELSE 0 END) AS miss,
      SUM(CASE WHEN kind = 'bunker' THEN 1 ELSE 0 END) AS bunker,
      SUM(CASE WHEN kind = 'flip' THEN 1 ELSE 0 END) AS flip
    FROM brand_flare_reactions WHERE flare_id = ?
  `,
    )
    .bind(id)
    .first<FlareCounts>();
  const mineRows = await db
    .prepare("SELECT kind FROM brand_flare_reactions WHERE flare_id = ? AND actor_hash = ?")
    .bind(id, actorHash)
    .all<{ kind: string }>();
  return {
    counts: {
      hit: Number(counts?.hit ?? 0),
      miss: Number(counts?.miss ?? 0),
      bunker: Number(counts?.bunker ?? 0),
      flip: Number(counts?.flip ?? 0),
    },
    mine: (mineRows.results ?? []).map((row) => row.kind),
  };
}

export function vettedFlareChannel(channel: {
  channelType?: string | null;
  verificationStatus?: string | null;
  publishingStatus?: string | null;
}) {
  return isVettedBusiness(channel);
}
