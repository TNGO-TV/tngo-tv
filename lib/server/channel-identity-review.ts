import { actorUserId } from "./request";

import { getD1 } from "../../db";
import { BrandStudioInputError, channelAuditStatement } from "./brand-studio";
import { wroteRow } from "./d1-changes";
function fail(code: string, message: string, status = 409): never {
  throw new BrandStudioInputError(code, message, status);
}
function bounded(value: unknown, min: number, max: number) {
  if (
    typeof value !== "string" ||
    /[\x00-\x1f\x7f]/.test(value) ||
    value.trim().length < min ||
    value.trim().length > max
  )
    fail("IDENTITY_REVIEW_INVALID", "Enter a bounded review reason and evidence reference.", 400);
  return value.trim();
}
async function channel(slug: string) {
  const value = await getD1()
    .prepare(
      "SELECT c.id,c.slug,c.name,c.channel_type AS channelType,c.version,c.verification_status AS verificationStatus,c.publishing_status AS publishingStatus FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id WHERE c.organization_id='org_tngo' AND c.slug=? AND c.channel_type IN ('creator','business') AND w.status='active'",
    )
    .bind(slug)
    .first<{
      id: string;
      slug: string;
      name: string;
      channelType: string;
      version: number;
      verificationStatus: string;
      publishingStatus: string;
    }>();
  if (!value) fail("IDENTITY_CHANNEL_NOT_FOUND", "Creator or Business workspace not found.", 404);
  return value;
}
export async function getChannelIdentityReview(slug: string) {
  return channel(slug);
}
export async function reviewChannelIdentity(
  slug: string,
  actor: string,
  request: Request,
  input: unknown,
) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    fail("IDENTITY_REVIEW_INVALID", "Send identity review details.", 400);
  const body = input as Record<string, unknown>;
  if (
    Object.keys(body).some(
      (key) => !["expectedVersion", "action", "reason", "evidenceReference"].includes(key),
    ) ||
    !Number.isSafeInteger(body.expectedVersion) ||
    Number(body.expectedVersion) < 1 ||
    !["verify", "revoke"].includes(String(body.action))
  )
    fail("IDENTITY_REVIEW_INVALID", "Choose an identity decision and its current version.", 400);
  const reason = bounded(body.reason, 8, 400),
    evidenceReference = bounded(body.evidenceReference, 8, 300);
  const current = await channel(slug),
    db = getD1();
  if (current.version !== body.expectedVersion)
    fail("IDENTITY_REVIEW_CONFLICT", "Channel details changed. Refresh before reviewing.");
  const owner = await db
    .prepare(
      "SELECT 1 AS allowed FROM organization_memberships WHERE organization_id='org_tngo' AND account_user_id=? AND status='active' AND role IN ('owner','platform_owner')",
    )
    .bind(actorUserId())
    .first();
  if (!owner)
    fail("IDENTITY_REVIEW_FORBIDDEN", "An active TNGo owner must review this identity.", 403);
  const nextStatus = body.action === "verify" ? "verified" : "pending",
    now = new Date().toISOString(),
    version = current.version + 1;
  const auditToken = crypto.randomUUID(),
    auditAction =
      body.action === "verify" ? "channel_identity.verified" : "channel_identity.revoked";
  const write = db
    .prepare(
      "UPDATE channels SET verification_status=?,publishing_status=CASE WHEN ?='pending' THEN 'draft' ELSE publishing_status END,version=version+1,updated_at=? WHERE organization_id='org_tngo' AND id=? AND version=? AND channel_type=? AND EXISTS(SELECT 1 FROM channel_studio_workspaces w WHERE w.channel_id=channels.id AND w.organization_id=channels.organization_id AND w.status='active') AND EXISTS(SELECT 1 FROM organization_memberships m WHERE m.organization_id=channels.organization_id AND m.account_user_id=? AND m.status='active' AND m.role IN ('owner','platform_owner'))",
    )
    .bind(
      nextStatus,
      nextStatus,
      now,
      current.id,
      current.version,
      current.channelType,
      actorUserId(),
    );
  const guard = {
    clause:
      "changes()=1 AND EXISTS(SELECT 1 FROM channels WHERE organization_id='org_tngo' AND id=? AND version=? AND verification_status=? AND updated_at=?)",
    binds: [current.id, version, nextStatus, now],
  };
  const audit = await channelAuditStatement(db, {
    actor,
    actorRole: "owner",
    channelId: current.id,
    request,
    action: auditAction,
    entityType: "channel_identity",
    entityId: current.id,
    payload: {
      auditToken,
      previousStatus: current.verificationStatus,
      status: nextStatus,
      version,
      reason,
      evidenceReference,
      publicationRequested: false,
    },
    guard,
  });
  const assertion = db
    .prepare(
      "SELECT json(CASE WHEN EXISTS(SELECT 1 FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id JOIN organization_memberships m ON m.organization_id=c.organization_id WHERE c.organization_id='org_tngo' AND c.id=? AND c.version=? AND c.verification_status=? AND c.updated_at=? AND w.status='active' AND m.account_user_id=? AND m.status='active' AND m.role IN ('owner','platform_owner')) AND EXISTS(SELECT 1 FROM channel_audit_events WHERE organization_id='org_tngo' AND channel_id=? AND entity_type='channel_identity' AND entity_id=? AND actor_email=? AND action=? AND json_extract(payload_json,'$.auditToken')=? AND json_extract(payload_json,'$.version')=?) THEN '{}' ELSE 'identity review conflict' END)",
    )
    .bind(
      current.id,
      version,
      nextStatus,
      now,
      actorUserId(),
      current.id,
      current.id,
      actor,
      auditAction,
      auditToken,
      version,
    );
  try {
    const result = await db.batch([write, audit, assertion]);
    if (!wroteRow(result[0]) || !wroteRow(result[1]))
      fail(
        "IDENTITY_REVIEW_CONFLICT",
        "Channel identity or owner access changed. Refresh before reviewing.",
      );
  } catch (error) {
    if (error instanceof BrandStudioInputError) throw error;
    if (error instanceof Error && /malformed JSON|identity review conflict/i.test(error.message))
      fail(
        "IDENTITY_REVIEW_CONFLICT",
        "Channel identity or owner access changed. Refresh before reviewing.",
      );
    throw error;
  }
  return channel(slug);
}
