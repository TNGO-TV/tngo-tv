import { getD1 } from "../../db";
import { sha256Hex } from "./crypto";
import { isVettedBusiness } from "../domain/vetted-publish";
import { actorEmail, actorUserId } from "./request";

export type PublicFlare = {
  id: string;
  body: string;
  alt: string;
  imagePath: string;
  width: number;
  height: number;
  saved: boolean;
};

type FlareRow = { id: string; body: string; alt: string; width: number; height: number };

const kinds = ["hit", "miss", "flip"] as const;
const publicFlareSql = `flare.status = 'live'
  AND NOT EXISTS (
    SELECT 1 FROM brand_flare_review review
    WHERE review.flare_id = flare.id AND review.state IN ('draft', 'hold')
  )`;
export type FlareReaction = (typeof kinds)[number];
export const FLARE_VISITOR_COOKIE = "tngo_flare_visitor";
/** New server-issued keys allowed for one network address in a day. */
export const FLARE_VISITORS_PER_DAY = 8;
/** New reaction rows one signed-in member can add in an hour. */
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
  return [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The visitor key already issued for this browser and network address. A key the browser invents does not count. */
export async function flareVisitorFromRequest(request: Request) {
  const id = readFlareVisitorCookie(request);
  if (!id) return "";
  const ipHash = await flareVisitorIpHash(request);
  const row = await getD1().prepare("SELECT id FROM brand_flare_visitors WHERE id = ? AND ip_hash = ?")
    .bind(id, ipHash).first<{ id: string }>();
  return row?.id ?? "";
}

/** Issues one HttpOnly visitor key, or keeps the key this browser was already given. */
export async function issueFlareVisitor(request: Request) {
  const db = getD1();
  const current = await flareVisitorFromRequest(request);
  if (current) return { id: current, setCookie: null as string | null };
  const ipHash = await flareVisitorIpHash(request);
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const count = await db.prepare("SELECT COUNT(*) AS n FROM brand_flare_visitors WHERE ip_hash = ? AND created_at >= ?")
    .bind(ipHash, since).first<{ n: number }>();
  if (Number(count?.n ?? 0) >= FLARE_VISITORS_PER_DAY) return { id: null as string | null, setCookie: null as string | null };
  const id = randomVisitorId();
  await db.prepare("INSERT INTO brand_flare_visitors (id, ip_hash, created_at) VALUES (?, ?, ?)")
    .bind(id, ipHash, new Date().toISOString()).run();
  return { id, setCookie: flareVisitorCookie(id, request) };
}

export function flareImagePath(slug: string, id: string) {
  return `/api/v1/channels/${encodeURIComponent(slug)}/flares/${encodeURIComponent(id)}/image`;
}

/** Signed-in account key. An email address is hashed and is never returned to the browser. */
export async function flareAccountKey(request: Request) {
  const id = actorUserId(request);
  if (id && !id.includes("@") && /^[A-Za-z0-9:_-]{8,200}$/.test(id)) return id;
  const email = actorEmail(request).trim().toLowerCase();
  if (!email || !email.includes("@")) return "";
  return sha256Hex(`tngo-flare-account\n${email}`);
}

export async function listPublicFlares(slug: string, accountKey = ""): Promise<PublicFlare[]> {
  const db = getD1();
  const rows = await db.prepare(`
    SELECT flare.id, flare.body, flare.image_alt AS alt, flare.image_width AS width, flare.image_height AS height
    FROM brand_flares flare
    JOIN channels channel ON channel.id = flare.channel_id AND channel.organization_id = flare.organization_id
    WHERE channel.organization_id = 'org_tngo' AND channel.slug = ?
      AND channel.verification_status = 'verified' AND channel.publishing_status = 'active'
      AND ${publicFlareSql}
    ORDER BY flare.created_at DESC, flare.id DESC
    LIMIT 24
  `).bind(slug).all<FlareRow>();
  const flares = rows.results ?? [];
  const saved = new Set<string>();
  if (accountKey && flares.length > 0) {
    const marks = flares.map(() => "?").join(", ");
    const saveRows = await db.prepare(`
      SELECT flare_id AS flareId FROM brand_flare_saves
      WHERE account_key = ? AND flare_id IN (${marks})
    `).bind(accountKey, ...flares.map((row) => row.id)).all<{ flareId: string }>();
    for (const row of saveRows.results ?? []) saved.add(row.flareId);
  }
  return flares.map((row) => ({
    id: row.id,
    body: row.body,
    alt: row.alt,
    width: row.width,
    height: row.height,
    imagePath: flareImagePath(slug, row.id),
    saved: saved.has(row.id),
  }));
}

/** A member account key. A 32-character visitor cookie is not a member. */
function memberAccountKey(value: string) {
  return /^[A-Za-z0-9:_-]{8,200}$/.test(value) && !value.includes("@") && !/^[a-f0-9]{32}$/.test(value);
}

export async function flareImage(slug: string, id: string) {
  return getD1().prepare(`
    SELECT flare.image_key AS imageKey
    FROM brand_flares flare
    JOIN channels channel ON channel.id = flare.channel_id AND channel.organization_id = flare.organization_id
    WHERE flare.id = ? AND channel.slug = ? AND flare.organization_id = 'org_tngo' AND ${publicFlareSql}
      AND channel.verification_status = 'verified' AND channel.publishing_status = 'active'
    LIMIT 1
  `).bind(id, slug).first<{ imageKey: string }>();
}

export async function recordFlareReaction(slug: string, id: string, kind: string, accountKey: string) {
  if (!kinds.includes(kind as FlareReaction) || !memberAccountKey(accountKey)) return null;
  const actorHash = await sha256Hex(`tngo-flare-member\n${accountKey}`);
  const db = getD1();
  const visitor = await db.prepare("SELECT id FROM brand_flare_visitors WHERE id = ?").bind(accountKey).first<{ id: string }>();
  if (visitor) return null;
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const recent = await db.prepare("SELECT COUNT(*) AS n FROM brand_flare_reactions WHERE actor_hash = ? AND created_at >= ?")
    .bind(actorHash, since).first<{ n: number }>();
  if (Number(recent?.n ?? 0) >= FLARE_REACTIONS_PER_HOUR) return { limited: true as const };
  const flare = await db.prepare(`
    SELECT flare.id FROM brand_flares flare
    JOIN channels channel ON channel.id = flare.channel_id AND channel.organization_id = flare.organization_id
    WHERE flare.id = ? AND channel.slug = ? AND ${publicFlareSql} AND flare.organization_id = 'org_tngo'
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
  const mineRows = await db.prepare("SELECT kind FROM brand_flare_reactions WHERE flare_id = ? AND actor_hash = ?")
    .bind(id, actorHash).all<{ kind: string }>();
  return { mine: (mineRows.results ?? []).map((row) => row.kind) };
}

export function vettedFlareChannel(channel: { channelType?: string | null; verificationStatus?: string | null; publishingStatus?: string | null }) {
  return isVettedBusiness(channel);
}

/** A signed-in creator or an official manufacturer or business channel may submit a Flare. */
export function canSubmitFlare(channel: { channelType?: string | null; verificationStatus?: string | null; publishingStatus?: string | null }) {
  const open = channel.verificationStatus === "verified" && channel.publishingStatus === "active";
  return open && (channel.channelType === "creator" || channel.channelType === "manufacturer" || channel.channelType === "business");
}

export async function saveFlare(slug: string, id: string, accountKey: string, saved: boolean) {
  if (!/^[A-Za-z0-9:_-]{8,200}$/.test(accountKey) || accountKey.includes("@")) return null;
  const db = getD1();
  const flare = await db.prepare(`
    SELECT flare.id FROM brand_flares flare
    JOIN channels channel ON channel.id = flare.channel_id AND channel.organization_id = flare.organization_id
    WHERE flare.id = ? AND channel.slug = ? AND ${publicFlareSql} AND flare.organization_id = 'org_tngo'
    LIMIT 1
  `).bind(id, slug).first<{ id: string }>();
  if (!flare) return null;
  const now = new Date().toISOString();
  if (saved) {
    await db.prepare(`
      INSERT INTO brand_flare_saves (flare_id, account_key, created_at) VALUES (?, ?, ?)
      ON CONFLICT (flare_id, account_key) DO NOTHING
    `).bind(id, accountKey, now).run();
  } else {
    await db.prepare("DELETE FROM brand_flare_saves WHERE flare_id = ? AND account_key = ?").bind(id, accountKey).run();
  }
  const mine = await db.prepare("SELECT 1 AS saved FROM brand_flare_saves WHERE flare_id = ? AND account_key = ?").bind(id, accountKey).first<{ saved: number }>();
  return { saved: Boolean(mine) };
}

export async function listStudioFlares(channelId: string) {
  const rows = await getD1().prepare(`
    SELECT flare.id, flare.body, flare.image_alt AS alt, flare.image_width AS width, flare.image_height AS height,
      COALESCE(review.state, 'live') AS reviewState
    FROM brand_flares flare
    LEFT JOIN brand_flare_review review ON review.flare_id = flare.id
    WHERE flare.organization_id = 'org_tngo' AND flare.channel_id = ? AND flare.status != 'removed'
    ORDER BY flare.created_at DESC, flare.id DESC
    LIMIT 24
  `).bind(channelId).all<{ id: string; body: string; alt: string; width: number; height: number; reviewState: string }>();
  return (rows.results ?? []).map((row) => ({
    id: row.id,
    body: row.body,
    alt: row.alt,
    width: row.width,
    height: row.height,
    reviewState: row.reviewState === "hold" || row.reviewState === "draft" || row.reviewState === "live" ? row.reviewState : "live",
  }));
}

export async function setFlareReview(channelId: string, id: string, state: "live" | "hold") {
  const db = getD1();
  const flare = await db.prepare(`
    SELECT id FROM brand_flares
    WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ? AND status != 'removed'
    LIMIT 1
  `).bind(id, channelId).first<{ id: string }>();
  if (!flare) return null;
  const now = new Date().toISOString();
  await db.prepare(`
    INSERT INTO brand_flare_review (flare_id, state, created_at, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (flare_id) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at
  `).bind(id, state, now, now).run();
  return { id, reviewState: state };
}

export async function flareStudioImage(channelId: string, id: string) {
  return getD1().prepare(`
    SELECT image_key AS imageKey FROM brand_flares
    WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ? AND status != 'removed'
    LIMIT 1
  `).bind(id, channelId).first<{ imageKey: string }>();
}

export async function recordPrivateFlare(input: { id: string; channelId: string; body: string; alt: string; imageKey: string; width: number; height: number; actor: string }) {
  const id = input.id;
  const now = new Date().toISOString();
  const db = getD1();
  await db.batch([
    db.prepare(`
      INSERT INTO brand_flares
        (id, organization_id, channel_id, body, image_key, image_width, image_height, image_alt, rights_confirmed, status, created_by, created_at)
      VALUES (?, 'org_tngo', ?, ?, ?, ?, ?, ?, 1, 'live', ?, ?)
    `).bind(id, input.channelId, input.body, input.imageKey, input.width, input.height, input.alt, input.actor, now),
    db.prepare(`
      INSERT INTO brand_flare_review (flare_id, state, created_at, updated_at) VALUES (?, 'draft', ?, ?)
    `).bind(id, now, now),
  ]);
  return { id, status: "draft" as const };
}
