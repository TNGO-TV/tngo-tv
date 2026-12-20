import { actorUserId } from "./request";
import { logError } from "./log";
import { CHANNEL_ARTWORK_SPECS } from "../domain/channel-studio";
import { getD1 } from "../../db";
import { BrandStudioInputError, channelAuditStatement, type BrandStudioRole } from "./brand-studio";
import { wroteRow } from "./d1-changes";
export const PUBLIC_BRAND_ARTWORK_SLOTS = [
  "channel_hero",
  "channel_hero_mobile",
  "logo_on_light",
  "logo_on_dark",
  "compact_mark",
] as const;
export type PublicProfileKind = "manufacturer" | "creator" | "business";
const requiredSlots = CHANNEL_ARTWORK_SPECS.filter((spec) => spec.required).map(
  (spec) => spec.slot,
);
type Recipient = {
  id: string;
  label: string;
  email: string;
};
export const BRAND_SOCIAL_NETWORKS = [
  { key: "instagram", label: "Instagram", hosts: ["instagram.com"] },
  { key: "youtube", label: "YouTube", hosts: ["youtube.com", "youtu.be"] },
  { key: "x", label: "X", hosts: ["x.com", "twitter.com"] },
  { key: "facebook", label: "Facebook", hosts: ["facebook.com", "fb.com"] },
] as const;
export type BrandSocialKey = (typeof BRAND_SOCIAL_NETWORKS)[number]["key"];
/** A brand's header buttons: where to buy, its catalogue and its product manuals. */
export const BRAND_SHOP_LINKS = [
  { key: "buyUrl", label: "Buy Now" },
  { key: "catalogueUrl", label: "Catalogue" },
  { key: "manualsUrl", label: "Product Manuals" },
] as const;
export type BrandShopKey = (typeof BRAND_SHOP_LINKS)[number]["key"];
type Draft = {
  description: string;
  websiteUrl?: string;
  buyUrl?: string;
  catalogueUrl?: string;
  manualsUrl?: string;
  social?: Partial<Record<BrandSocialKey, string>>;
  updates?: Array<{ title: string; description: string; url: string; kind: string }>;
  userExperienceVideoIds?: string[];
  services?: Array<{ title: string; description: string; url: string }>;
  officialContactUrl: string;
  recipients: Recipient[];
};
type Artwork = {
  channelId: string;
  id: string;
  slot: string;
  assetId: string;
  version: number;
  alt: string;
  status: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
};
type Disclosure = {
  channelId: string;
  id: string;
  version: number;
  kind: string;
  text: string;
};
type Snapshot = {
  channelVersion: number;
  name: string;
  draft: Draft;
  artwork: Artwork[];
  disclosures: Disclosure[];
};
type ProfileRow = {
  channelId: string;
  draftJson: string;
  publishedJson: string | null;
  status: string;
  version: number;
};
type Channel = {
  id: string;
  slug: string;
  name: string;
  version: number;
  verificationStatus: string;
  publishingStatus: string;
};
function fail(code: string, message: string, status = 409): never {
  throw new BrandStudioInputError(code, message, status);
}
function text(value: unknown, min: number, max: number) {
  if (typeof value !== "string" || /[\x00-\x08\x0b-\x1f\x7f]/.test(value))
    fail("PROFILE_TEXT_INVALID", "Enter valid profile text.", 400);
  const result = value.trim();
  if (result.length < min || result.length > max)
    fail("PROFILE_TEXT_INVALID", "Profile text has an invalid length.", 400);
  return result;
}
export function validateBrandProfileDraft(
  input: unknown,
  kind: PublicProfileKind = "manufacturer",
): Draft {
  if (!input || typeof input !== "object" || Array.isArray(input))
    fail("PROFILE_INVALID", "Send profile details.", 400);
  if (kind !== "manufacturer" && kind !== "creator" && kind !== "business")
    fail("PROFILE_KIND_INVALID", "Unsupported public profile.", 400);
  const body = input as Record<string, unknown>;
  if (
    kind !== "manufacturer" &&
    body.userExperienceVideoIds !== undefined &&
    (!Array.isArray(body.userExperienceVideoIds) || body.userExperienceVideoIds.length > 0)
  )
    fail("PROFILE_EXPERIENCES_INVALID", "Customer video selections belong to Brand profiles.", 400);
  const description = text(body.description, 1, 600);
  const officialContactUrl = text(
    body.officialContactUrl ?? (kind !== "manufacturer" ? "" : undefined),
    kind !== "manufacturer" ? 0 : 1,
    2000,
  );
  if (officialContactUrl)
    try {
      const url = new URL(officialContactUrl);
      if (url.protocol !== "https:" || url.username || url.password || !url.hostname.includes("."))
        throw Error();
    } catch {
      fail("PROFILE_URL_INVALID", "Enter an HTTPS contact URL without credentials.", 400);
    }
  const recipientInput = body.recipients ?? (kind !== "manufacturer" ? [] : undefined);
  if (
    !Array.isArray(recipientInput) ||
    recipientInput.length < (kind !== "manufacturer" ? 0 : 1) ||
    recipientInput.length > 10
  )
    fail("PROFILE_RECIPIENTS_INVALID", "Enter one to ten contact routes.", 400);
  const recipients = recipientInput.map((item: unknown) => {
    if (!item || typeof item !== "object")
      fail("PROFILE_RECIPIENTS_INVALID", "Enter valid contact routes.", 400);
    const row = item as Record<string, unknown>;
    const id = text(row.id, 1, 64);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))
      fail("PROFILE_ROUTE_INVALID", "Use simple contact route identifiers.", 400);
    const label = text(row.label, 1, 120);
    const email = text(row.email, 3, 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))
      fail("PROFILE_EMAIL_INVALID", "Enter a valid contact email.", 400);
    return {
      id,
      label,
      email,
    };
  });
  if (new Set(recipients.map((r) => r.id)).size !== recipients.length)
    fail("PROFILE_ROUTE_DUPLICATE", "Contact route identifiers must be unique.", 400);
  const secureUrl = (value: unknown) => {
    const result = text(value, 1, 2000);
    try {
      const url = new URL(result);
      if (url.protocol !== "https:" || url.username || url.password || !url.hostname.includes("."))
        throw Error();
    } catch {
      fail("PROFILE_URL_INVALID", "Enter an HTTPS website URL without credentials.", 400);
    }
    return result;
  };
  const websiteUrl = body.websiteUrl ? secureUrl(body.websiteUrl) : undefined;
  const shop: Partial<Record<BrandShopKey, string>> = {};
  for (const { key } of BRAND_SHOP_LINKS) {
    if (!body[key]) continue;
    if (kind !== "manufacturer")
      fail(
        "PROFILE_SHOP_INVALID",
        "Buy, catalogue and manual links belong to Brand profiles.",
        400,
      );
    shop[key] = secureUrl(body[key]);
  }
  if (
    body.social !== undefined &&
    (!body.social || typeof body.social !== "object" || Array.isArray(body.social))
  )
    fail("PROFILE_SOCIAL_INVALID", "Enter valid social links.", 400);
  const socialInput = (body.social ?? {}) as Record<string, unknown>;
  if (Object.keys(socialInput).some((key) => !BRAND_SOCIAL_NETWORKS.some((n) => n.key === key)))
    fail("PROFILE_SOCIAL_INVALID", "Use Instagram, YouTube, X and Facebook links.", 400);
  const social: Partial<Record<BrandSocialKey, string>> = {};
  for (const network of BRAND_SOCIAL_NETWORKS) {
    const value = socialInput[network.key];
    if (!value) continue;
    const href = secureUrl(value);
    const host = new URL(href).hostname.replace(/^(www\.|m\.)/, "");
    if (!network.hosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`)))
      fail("PROFILE_SOCIAL_INVALID", `Enter a ${network.label} address.`, 400);
    social[network.key] = href;
  }
  if (
    body.services !== undefined &&
    (kind !== "business" || !Array.isArray(body.services) || body.services.length > 12)
  )
    fail(
      "PROFILE_SERVICES_INVALID",
      "Use up to twelve products or services on a Business profile.",
      400,
    );
  const services = (body.services as unknown[] | undefined)?.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item))
      fail("PROFILE_SERVICES_INVALID", "Enter valid product or service details.", 400);
    const service = item as Record<string, unknown>;
    if (Object.keys(service).some((key) => !["title", "description", "url"].includes(key)))
      fail(
        "PROFILE_SERVICES_INVALID",
        "Use the product or service title, description and destination.",
        400,
      );
    return {
      title: text(service.title, 1, 100),
      description: text(service.description, 1, 600),
      url: secureUrl(service.url),
    };
  });

  if (body.updates !== undefined && (!Array.isArray(body.updates) || body.updates.length > 3))
    fail("PROFILE_UPDATES_INVALID", "Use up to three updates.", 400);
  const updates = (body.updates as unknown[] | undefined)?.map((item) => {
    if (!item || typeof item !== "object")
      fail("PROFILE_UPDATES_INVALID", "Enter valid update details.", 400);
    const update = item as Record<string, unknown>;
    return {
      title: text(update.title, 1, 100),
      description: text(update.description, 1, 300),
      url: secureUrl(update.url),
      kind: ["News", "Launch", "Special"].includes(String(update.kind))
        ? String(update.kind)
        : "News",
    };
  });
  if (
    body.userExperienceVideoIds !== undefined &&
    (!Array.isArray(body.userExperienceVideoIds) ||
      body.userExperienceVideoIds.length > 3 ||
      body.userExperienceVideoIds.some(
        (id) => typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id),
      ) ||
      new Set(body.userExperienceVideoIds).size !== body.userExperienceVideoIds.length)
  )
    fail("PROFILE_EXPERIENCES_INVALID", "Select up to three different customer videos.", 400);
  return {
    description,
    officialContactUrl,
    recipients,
    ...(websiteUrl ? { websiteUrl } : {}),
    ...shop,
    ...(Object.keys(social).length ? { social } : {}),
    ...(updates ? { updates } : {}),
    ...(services ? { services } : {}),
    ...(body.userExperienceVideoIds
      ? { userExperienceVideoIds: body.userExperienceVideoIds as string[] }
      : {}),
  };
}
function version(input: unknown) {
  if (!Number.isSafeInteger(input) || Number(input) < 0)
    fail("PROFILE_VERSION_REQUIRED", "Refresh the profile before changing it.");
  return Number(input);
}
async function channelBy(
  field: "id" | "slug",
  value: string,
  kind: PublicProfileKind = "manufacturer",
) {
  if (kind !== "manufacturer" && kind !== "creator" && kind !== "business") return null;
  return getD1()
    .prepare(
      `SELECT c.id,c.slug,c.name,c.version,c.verification_status AS verificationStatus,c.publishing_status AS publishingStatus FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id WHERE c.organization_id='org_tngo' AND c.channel_type=? AND w.status='active' AND c.${field}=? LIMIT 1`,
    )
    .bind(kind, value)
    .first<Channel>();
}
async function profile(channelId: string) {
  return getD1()
    .prepare(
      "SELECT channel_id AS channelId,draft_json AS draftJson,published_json AS publishedJson,status,version FROM channel_public_profiles WHERE organization_id='org_tngo' AND channel_id=?",
    )
    .bind(channelId)
    .first<ProfileRow>();
}
async function identities(channelId?: string, published = false) {
  // Working slots drive readiness and the next publication. Public requests resolve
  // only the immutable approvals selected by the existing publication snapshot.
  const artworkTable = published ? "channel_artwork_public_versions" : "channel_artwork_assets";
  const publishedFilter = published
    ? `AND EXISTS (
    SELECT 1 FROM channel_public_profiles p, json_each(p.published_json, '$.artwork') snapshot
    WHERE p.organization_id=a.organization_id AND p.channel_id=a.channel_id AND p.status='published'
      AND json_extract(snapshot.value, '$.id')=a.id
      AND json_extract(snapshot.value, '$.version')=a.version
  )`
    : "";
  const [artwork, disclosures] = await Promise.all([
    getD1()
      .prepare(
        `SELECT a.channel_id AS channelId,a.id,a.slot,a.asset_id AS assetId,a.version,a.alt_text AS alt,a.status,a.reviewed_by AS reviewedBy,a.reviewed_at AS reviewedAt FROM ${artworkTable} a JOIN media_assets m ON m.id=a.asset_id AND m.organization_id=a.organization_id WHERE a.organization_id='org_tngo' AND (? IS NULL OR a.channel_id=?) AND m.kind='channel_artwork' AND m.status='ready' AND m.archive_provider='r2_owned' AND m.storage_key IS NOT NULL ${publishedFilter} ORDER BY a.slot`,
      )
      .bind(channelId ?? null, channelId ?? null)
      .all<Artwork>(),
    getD1()
      .prepare(
        `SELECT channel_id AS channelId,id,version,disclosure_kind AS kind,disclosure_text AS text FROM channel_relationship_disclosures d WHERE organization_id='org_tngo' AND (? IS NULL OR channel_id=?) AND status='active' AND version=(SELECT MAX(newer.version) FROM channel_relationship_disclosures newer WHERE newer.organization_id=d.organization_id AND newer.channel_id=d.channel_id AND newer.disclosure_kind=d.disclosure_kind) ORDER BY disclosure_kind,version DESC,id`,
      )
      .bind(channelId ?? null, channelId ?? null)
      .all<Disclosure>(),
  ]);
  return {
    artwork: artwork.results.filter((a) => PUBLIC_BRAND_ARTWORK_SLOTS.some((s) => s === a.slot)),
    disclosures: disclosures.results,
  };
}
function readyArtwork(artwork: Artwork[]) {
  return requiredSlots.every((slot) =>
    artwork.some(
      (a) =>
        a.slot === slot && a.status === "approved" && a.reviewedBy && a.reviewedAt && a.alt.trim(),
    ),
  );
}
export async function getBrandPublicProfile(
  channelId: string,
  kind: PublicProfileKind = "manufacturer",
) {
  const channel = await channelBy("id", channelId, kind);
  if (!channel)
    fail(
      "PROFILE_CHANNEL_NOT_FOUND",
      kind === "business"
        ? "Business workspace not found."
        : kind === "creator"
          ? "Creator workspace not found."
          : "Manufacturer workspace not found.",
      404,
    );
  const [row, refs] = await Promise.all([profile(channelId), identities(channelId)]);
  return {
    channel,
    version: row?.version ?? 0,
    status: row?.status ?? "draft",
    draft: row
      ? (JSON.parse(row.draftJson) as Draft)
      : {
          description: "",
          officialContactUrl: "",
          recipients: [],
        },
    published: Boolean(row?.publishedJson && row.status === "published"),
    artwork: PUBLIC_BRAND_ARTWORK_SLOTS.map((slot) => ({
      slot,
      required: requiredSlots.some((s) => s === slot),
      ...refs.artwork.find((a) => a.slot === slot),
      ready: refs.artwork.some(
        (a) =>
          a.slot === slot &&
          a.status === "approved" &&
          a.reviewedBy &&
          a.reviewedAt &&
          a.alt.trim(),
      ),
    })),
    ready:
      readyArtwork(refs.artwork) &&
      refs.disclosures.some((d) => d.kind === "official_channel_authorship" && d.text.trim()),
  };
}
export async function saveBrandPublicProfile(
  channelId: string,
  actor: string,
  request: Request,
  input: {
    expectedVersion?: unknown;
  },
  actorRole: BrandStudioRole = "brand_editor",
  kind: PublicProfileKind = "manufacturer",
) {
  if (!input || typeof input !== "object") fail("PROFILE_INVALID", "Send profile details.", 400);
  const expected = version(input.expectedVersion);
  const draft = validateBrandProfileDraft(input, kind);
  if (!(await channelBy("id", channelId, kind)))
    fail(
      "PROFILE_CHANNEL_NOT_FOUND",
      kind === "business"
        ? "Business workspace not found."
        : kind === "creator"
          ? "Creator workspace not found."
          : "Manufacturer workspace not found.",
      404,
    );
  const db = getD1(),
    now = new Date().toISOString(),
    draftJson = JSON.stringify(draft);
  const activeScope =
    "EXISTS(SELECT 1 FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id WHERE c.id=? AND c.organization_id='org_tngo' AND c.channel_type=? AND w.status='active')";
  const write =
    expected === 0
      ? db
          .prepare(
            `INSERT INTO channel_public_profiles(channel_id,organization_id,draft_json,status,version,updated_by,created_at,updated_at) SELECT ?,'org_tngo',?,'draft',1,?,?,? WHERE ${activeScope} ON CONFLICT(channel_id) DO NOTHING`,
          )
          .bind(channelId, draftJson, actor, now, now, channelId, kind)
      : db
          .prepare(
            `UPDATE channel_public_profiles SET draft_json=?,version=version+1,updated_by=?,updated_at=? WHERE organization_id='org_tngo' AND channel_id=? AND version=? AND ${activeScope}`,
          )
          .bind(draftJson, actor, now, channelId, expected, channelId, kind);
  const audit = await channelAuditStatement(db, {
    actor,
    actorRole,
    channelId,
    request,
    action: "channel_public_profile.saved",
    entityType: "channel_public_profile",
    entityId: channelId,
    payload: {
      version: expected + 1,
    },
    guard: {
      clause:
        "changes()=1 AND EXISTS(SELECT 1 FROM channel_public_profiles WHERE channel_id=? AND organization_id='org_tngo' AND version=? AND updated_by=? AND updated_at=? AND draft_json=?)",
      binds: [channelId, expected + 1, actor, now, draftJson],
    },
  });
  const [, auditResult] = await db.batch([write, audit]);
  // The audit guard checks the direct profile write with SQLite changes(); see lib/server/d1-changes.ts.
  if (!wroteRow(auditResult))
    fail("PROFILE_VERSION_CONFLICT", "The profile changed. Refresh before saving.");
  return getBrandPublicProfile(channelId, kind);
}
export async function reviewBrandPublicProfile(
  slug: string,
  actor: string,
  request: Request,
  input: {
    expectedVersion?: unknown;
    action?: unknown;
    officialChannelDisclosure?: unknown;
  },
  kind: PublicProfileKind = "manufacturer",
) {
  if (!input || typeof input !== "object") fail("PROFILE_INVALID", "Send profile details.", 400);
  const expected = version(input.expectedVersion);
  if (input.action !== "publish" && input.action !== "withdraw")
    fail("PROFILE_ACTION_INVALID", "Choose publish or withdraw.", 400);
  const channel = await channelBy("slug", slug, kind);
  if (!channel)
    fail(
      "PROFILE_CHANNEL_NOT_FOUND",
      kind === "business"
        ? "Business workspace not found."
        : kind === "creator"
          ? "Creator workspace not found."
          : "Manufacturer workspace not found.",
      404,
    );
  const row = await profile(channel.id);
  if (!row || row.version !== expected)
    fail("PROFILE_VERSION_CONFLICT", "The profile changed. Refresh before reviewing.");
  if (
    kind !== "manufacturer" &&
    input.action === "publish" &&
    channel.verificationStatus !== "verified"
  )
    fail(
      "PROFILE_IDENTITY_APPROVAL_REQUIRED",
      "Complete identity review before reviewing this public profile.",
    );
  const refs = await identities(channel.id);
  const draft = validateBrandProfileDraft(JSON.parse(row.draftJson), kind);
  const existingDisclosure = refs.disclosures.find((d) => d.kind === "official_channel_authorship");
  const suppliedDisclosure =
    input.officialChannelDisclosure === undefined
      ? existingDisclosure?.text
      : text(input.officialChannelDisclosure, 1, 600);
  let newDisclosure: Disclosure | null = null;
  if (
    input.action === "publish" &&
    suppliedDisclosure &&
    suppliedDisclosure !== existingDisclosure?.text
  ) {
    const latest = await getD1()
      .prepare(
        "SELECT COALESCE(MAX(version),0) AS version FROM channel_relationship_disclosures WHERE organization_id='org_tngo' AND channel_id=? AND disclosure_kind='official_channel_authorship'",
      )
      .bind(channel.id)
      .first<{
        version: number;
      }>();
    newDisclosure = {
      channelId: channel.id,
      id: `authorship_${crypto.randomUUID()}`,
      version: Number(latest?.version ?? 0) + 1,
      kind: "official_channel_authorship",
      text: suppliedDisclosure,
    };
    refs.disclosures = refs.disclosures
      .filter((d) => d.kind !== "official_channel_authorship")
      .concat(newDisclosure)
      .sort((a, b) => a.kind.localeCompare(b.kind));
  }
  if (
    input.action === "publish" &&
    (!readyArtwork(refs.artwork) ||
      !refs.disclosures.some((d) => d.kind === "official_channel_authorship" && d.text.trim()))
  )
    fail(
      "PROFILE_APPROVAL_REQUIRED",
      "Approve the required logo and landscape hero, and confirm the official authorship disclosure before publishing.",
    );
  const snapshot: Snapshot = {
    channelVersion: channel.version + 1,
    name: channel.name,
    draft,
    artwork: refs.artwork.filter((a) => a.status === "approved" && a.reviewedBy && a.reviewedAt),
    disclosures: refs.disclosures,
  };
  const db = getD1(),
    now = new Date().toISOString(),
    token = crypto.randomUUID(),
    published = input.action === "publish";
  // Recheck every reviewed identity inside the same write transaction, not only at preflight.
  const guards: string[] = [],
    binds: Array<string | number> = [];
  if (kind !== "manufacturer") {
    guards.push(
      "EXISTS(SELECT 1 FROM channels WHERE organization_id='org_tngo' AND id=? AND verification_status='verified')",
    );
    binds.push(channel.id);
  }
  const ownerGuard =
    kind !== "manufacturer"
      ? " AND EXISTS(SELECT 1 FROM organization_memberships WHERE organization_id='org_tngo' AND account_user_id=? AND status='active' AND role IN ('owner','platform_owner'))"
      : "";
  for (const a of refs.artwork) {
    guards.push(
      "EXISTS(SELECT 1 FROM channel_artwork_assets a JOIN media_assets m ON m.id=a.asset_id AND m.organization_id=a.organization_id WHERE a.organization_id='org_tngo' AND a.channel_id=? AND a.id=? AND a.asset_id=? AND a.version=? AND a.status=? AND m.kind='channel_artwork' AND m.status='ready' AND m.archive_provider='r2_owned' AND m.storage_key IS NOT NULL)",
    );
    binds.push(channel.id, a.id, a.assetId, a.version, a.status);
  }
  for (const d of refs.disclosures) {
    guards.push(
      "EXISTS(SELECT 1 FROM channel_relationship_disclosures WHERE organization_id='org_tngo' AND channel_id=? AND id=? AND version=? AND status='active' AND disclosure_text=?)",
    );
    binds.push(channel.id, d.id, d.version, d.text);
  }
  guards.push(
    "(SELECT COUNT(*) FROM channel_relationship_disclosures d WHERE organization_id='org_tngo' AND channel_id=? AND status='active' AND version=(SELECT MAX(n.version) FROM channel_relationship_disclosures n WHERE n.organization_id=d.organization_id AND n.channel_id=d.channel_id AND n.disclosure_kind=d.disclosure_kind))=?",
  );
  binds.push(channel.id, refs.disclosures.length);
  const write = db
    .prepare(
      `UPDATE channel_public_profiles SET status=?,published_json=?,publication_token=?,published_by=?,published_at=?,version=version+1,updated_by=?,updated_at=? WHERE organization_id='org_tngo' AND channel_id=? AND version=? AND EXISTS(SELECT 1 FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id WHERE c.id=channel_public_profiles.channel_id AND c.organization_id='org_tngo' AND c.version=? AND c.channel_type=? AND w.status='active') ${ownerGuard} ${published ? "AND " + guards.join(" AND ") : ""}`,
    )
    .bind(
      published ? "published" : "withdrawn",
      published ? JSON.stringify(snapshot) : row.publishedJson,
      token,
      actor,
      now,
      actor,
      now,
      channel.id,
      expected,
      channel.version,
      kind,
      ...(kind !== "manufacturer" ? [actorUserId()] : []),
      ...(published ? binds : []),
    );
  const activate = db
    .prepare(
      `UPDATE channels SET verification_status=CASE WHEN ?=1 THEN 'verified' ELSE verification_status END,publishing_status=?,version=version+1,updated_at=? WHERE organization_id='org_tngo' AND id=? AND version=? AND EXISTS(SELECT 1 FROM channel_public_profiles WHERE channel_id=channels.id AND organization_id=channels.organization_id AND publication_token=? AND version=?)`,
    )
    .bind(
      published && kind === "manufacturer" ? 1 : 0,
      published ? "active" : "draft",
      now,
      channel.id,
      channel.version,
      token,
      expected + 1,
    );
  const audit = await channelAuditStatement(db, {
    actor,
    actorRole: "owner",
    channelId: channel.id,
    request,
    action: published ? "channel_public_profile.published" : "channel_public_profile.withdrawn",
    entityType: "channel_public_profile",
    entityId: channel.id,
    payload: {
      version: expected + 1,
      publicationToken: token,
    },
    guard: {
      clause:
        "EXISTS(SELECT 1 FROM channel_public_profiles WHERE channel_id=? AND organization_id='org_tngo' AND publication_token=? AND version=?)",
      binds: [channel.id, token, expected + 1],
    },
  });
  const statements: D1PreparedStatement[] = [];
  if (newDisclosure && published) {
    const artGuards = refs.artwork
      .map(
        () =>
          "EXISTS(SELECT 1 FROM channel_artwork_assets a JOIN media_assets m ON m.id=a.asset_id AND m.organization_id=a.organization_id WHERE a.organization_id='org_tngo' AND a.channel_id=? AND a.id=? AND a.asset_id=? AND a.version=? AND a.status=? AND m.kind='channel_artwork' AND m.status='ready' AND m.archive_provider='r2_owned' AND m.storage_key IS NOT NULL)",
      )
      .join(" AND ");
    statements.push(
      db
        .prepare(
          `INSERT INTO channel_relationship_disclosures(id,organization_id,channel_id,disclosure_kind,disclosure_text,version,status,recorded_by,effective_from,created_at) SELECT ?,'org_tngo',?,'official_channel_authorship',?,?,'active',?,?,? WHERE EXISTS(SELECT 1 FROM channel_public_profiles WHERE organization_id='org_tngo' AND channel_id=? AND version=?) AND EXISTS(SELECT 1 FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id WHERE c.id=? AND c.organization_id='org_tngo' AND c.version=? AND c.channel_type=? AND w.status='active') AND ${artGuards || "1=1"}`,
        )
        .bind(
          newDisclosure.id,
          channel.id,
          newDisclosure.text,
          newDisclosure.version,
          actor,
          now,
          now,
          channel.id,
          expected,
          channel.id,
          channel.version,
          kind,
          ...refs.artwork.flatMap((a) => [channel.id, a.id, a.assetId, a.version, a.status]),
        ),
    );
  }
  statements.push(write, activate, audit);
  statements.push(
    db
      .prepare(
        `SELECT json(CASE WHEN EXISTS(SELECT 1 FROM channel_public_profiles p JOIN channels c ON c.id=p.channel_id AND c.organization_id=p.organization_id WHERE p.organization_id='org_tngo' AND p.channel_id=? AND p.publication_token=? AND p.version=? AND c.version=?) AND EXISTS(SELECT 1 FROM channel_audit_events WHERE organization_id='org_tngo' AND channel_id=? AND entity_type='channel_public_profile' AND entity_id=? AND actor_email=? AND action=? AND json_extract(payload_json,'$.publicationToken')=? AND json_extract(payload_json,'$.version')=?) THEN '{}' ELSE 'publication conflict' END)`,
      )
      .bind(
        channel.id,
        token,
        expected + 1,
        channel.version + 1,
        channel.id,
        channel.id,
        actor,
        published ? "channel_public_profile.published" : "channel_public_profile.withdrawn",
        token,
        expected + 1,
      ),
  );
  let results: D1Result[];
  try {
    results = await db.batch(statements);
  } catch {
    fail(
      "PROFILE_VERSION_CONFLICT",
      "The profile or approved assets changed. Refresh before publishing.",
    );
  }
  if (results.slice(0, -1).some((r) => !wroteRow(r)))
    fail(
      "PROFILE_VERSION_CONFLICT",
      "The profile or approved assets changed. Refresh before publishing.",
    );
  return getBrandPublicProfile(channel.id, kind);
}
function resolveSnapshot(
  channel: Channel,
  row: ProfileRow,
  refs: {
    artwork: Artwork[];
    disclosures: Disclosure[];
  },
  kind: PublicProfileKind = "manufacturer",
) {
  if (
    channel.verificationStatus !== "verified" ||
    channel.publishingStatus !== "active" ||
    row.status !== "published" ||
    !row.publishedJson
  )
    return null;
  try {
    const snapshot = JSON.parse(row.publishedJson) as Snapshot;
    if (
      snapshot.channelVersion !== channel.version ||
      snapshot.name !== channel.name ||
      !readyArtwork(snapshot.artwork) ||
      !snapshot.disclosures.some((d) => d.kind === "official_channel_authorship" && d.text.trim())
    )
      return null;
    // Published approvals remain valid through replacement drafts; revocations and
    // unavailable original bytes still fail closed. No working revision is inferred here.
    if (
      !snapshot.artwork.every((approved) =>
        refs.artwork.some((current) => JSON.stringify(approved) === JSON.stringify(current)),
      ) ||
      JSON.stringify(snapshot.disclosures) !== JSON.stringify(refs.disclosures)
    )
      return null;
    validateBrandProfileDraft(snapshot.draft, kind);
    return {
      channel,
      snapshot,
    };
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.brands.profile", error);
    }

    return null;
  }
}
async function publishedIdentity(slug: string, kind: PublicProfileKind = "manufacturer") {
  const channel = await channelBy("slug", slug, kind);
  if (!channel) return null;
  const row = await profile(channel.id);
  if (!row) return null;
  return resolveSnapshot(channel, row, await identities(channel.id, true), kind);
}
function projectPublishedBrand(
  {
    channel,
    snapshot,
  }: {
    channel: Channel;
    snapshot: Snapshot;
  },
  kind: PublicProfileKind = "manufacturer",
) {
  const art = (slot: string) => snapshot.artwork.find((a) => a.slot === slot)!;
  const logoSlot = (slot: string) =>
    snapshot.artwork.some((a) => a.slot === slot) ? slot : "logo_on_light";
  const url = (slot: string) =>
    `/api/v1/${kind === "business" ? "business" : kind === "creator" ? "creator" : "brand"}-artwork/${encodeURIComponent(channel.slug)}/${slot}`;
  const logoUrl = (slot: string) =>
    url(slot) +
    (kind === "manufacturer"
      ? `?v=${encodeURIComponent(`${art(slot).id}:${art(slot).version}`)}`
      : "");
  return {
    id: channel.id,
    slug: channel.slug,
    name: snapshot.name,
    description: snapshot.draft.description,
    websiteUrl: snapshot.draft.websiteUrl,
    shopLinks: BRAND_SHOP_LINKS.flatMap(({ key, label }) =>
      snapshot.draft[key] ? [{ label, href: snapshot.draft[key]! }] : [],
    ),
    socialLinks: BRAND_SOCIAL_NETWORKS.flatMap(({ key, label }) => {
      const profileUrl = snapshot.draft.social?.[key];
      return profileUrl ? [{ provider: key, label, profileUrl, handle: "" }] : [];
    }),
    updates: snapshot.draft.updates,
    ...(kind === "business" ? { services: snapshot.draft.services ?? [] } : {}),
    userExperienceVideoIds: snapshot.draft.userExperienceVideoIds,
    verificationStatus: "verified" as const,
    publishingStatus: "active" as const,
    relationshipDisclosure: snapshot.disclosures
      .filter((d) => d.kind !== "official_channel_authorship")
      .map((d) => d.text)
      .join(" "),
    officialChannelDisclosure: snapshot.disclosures.find(
      (d) => d.kind === "official_channel_authorship",
    )!.text,
    channelPath: `/${kind === "business" ? "businesses" : kind === "creator" ? "creators" : "brands"}/${channel.slug}`,
    hero: {
      image: url("channel_hero"),
      ...(snapshot.artwork.some((a) => a.slot === "channel_hero_mobile")
        ? { mobileImage: url("channel_hero_mobile") }
        : {}),
      alt: art("channel_hero").alt,
      position: "center",
    },
    logo: {
      hero: logoUrl(kind === "manufacturer" ? logoSlot("logo_on_dark") : "logo_on_light"),
      card: logoUrl("logo_on_light"),
      compact: logoUrl(logoSlot("compact_mark")),
      alt: art("logo_on_light").alt,
      surface: "light" as const,
    },
    contact: {
      officialUrl: snapshot.draft.officialContactUrl,
      recipients: snapshot.draft.recipients,
    },
  };
}
export async function getPublishedBrandProfile(
  slug: string,
  kind: PublicProfileKind = "manufacturer",
) {
  const resolved = await publishedIdentity(slug, kind);
  return resolved ? projectPublishedBrand(resolved, kind) : null;
}
export async function getPublishedBrandProfiles(kind: PublicProfileKind = "manufacturer") {
  const [rows, refs] = await Promise.all([
    getD1()
      .prepare(
        `SELECT c.id,c.slug,c.name,c.version,c.verification_status AS verificationStatus,c.publishing_status AS publishingStatus,p.channel_id AS channelId,p.draft_json AS draftJson,p.published_json AS publishedJson,p.status,p.version AS profileVersion FROM channels c JOIN channel_public_profiles p ON p.channel_id=c.id AND p.organization_id=c.organization_id JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id WHERE c.organization_id='org_tngo' AND c.channel_type=? AND c.verification_status='verified' AND c.publishing_status='active' AND w.status='active' AND p.status='published' ORDER BY c.name,c.id`,
      )
      .bind(kind)
      .all<
        Channel &
          Omit<ProfileRow, "version"> & {
            profileVersion: number;
          }
      >(),
    identities(undefined, true),
  ]);
  return rows.results.flatMap((row) => {
    const resolved = resolveSnapshot(
      row,
      {
        ...row,
        version: row.profileVersion,
      },
      {
        artwork: refs.artwork.filter((a) => a.channelId === row.id),
        disclosures: refs.disclosures.filter((d) => d.channelId === row.id),
      },
      kind,
    );
    return resolved ? [projectPublishedBrand(resolved, kind)] : [];
  });
}
export async function getPublishedBrandArtwork(
  slug: string,
  slot: string,
  kind: PublicProfileKind = "manufacturer",
) {
  if (!PUBLIC_BRAND_ARTWORK_SLOTS.some((s) => s === slot)) return null;
  const resolved = await publishedIdentity(slug, kind);
  if (!resolved) return null;
  const art = resolved.snapshot.artwork.find((a) => a.slot === slot);
  if (!art) return null;
  const asset = await getD1()
    .prepare(
      `SELECT a.channel_id AS channelId,m.storage_key AS storageKey,m.mime_type AS mimeType,m.byte_size AS byteSize,m.sha256 FROM channel_artwork_public_versions a JOIN media_assets m ON m.id=a.asset_id AND m.organization_id=a.organization_id WHERE a.organization_id='org_tngo' AND a.channel_id=? AND a.id=? AND a.asset_id=? AND a.version=? AND a.status='approved' AND m.status='ready' AND m.kind='channel_artwork' AND m.archive_provider='r2_owned'`,
    )
    .bind(resolved.channel.id, art.id, art.assetId, art.version)
    .first<{
      channelId: string;
      storageKey: string;
      mimeType: string;
      byteSize: number;
      sha256: string;
    }>();
  return asset ? { ...asset, version: `${art.id}:${art.version}` } : null;
}
