import { actorUserId } from "./request";
import { getD1 } from "../../db";
import { BrandStudioInputError, channelAuditStatement } from "./brand-studio";
import { wroteRow } from "./d1-changes";

export type BrandCapabilities = {
  channelId: string;
  plan: "standard" | "premium";
  version: number;
  featuredLimit: 3 | 12;
  productLimit: 3 | 12;
  source: "default" | "owner_configuration";
};
function fail(code: string, message: string, status = 409): never {
  throw new BrandStudioInputError(code, message, status);
}
async function channel(field: "id" | "slug", value: string) {
  return getD1()
    .prepare(
      `SELECT c.id FROM channels c JOIN channel_studio_workspaces w
    ON w.channel_id=c.id AND w.organization_id=c.organization_id
    WHERE c.organization_id='org_tngo' AND c.channel_type='manufacturer'
      AND w.status='active' AND c.${field}=? LIMIT 1`,
    )
    .bind(value)
    .first<{ id: string }>();
}
export async function getBrandCapabilities(channelId: string): Promise<BrandCapabilities> {
  if (!(await channel("id", channelId)))
    fail("BRAND_CAPABILITY_CHANNEL_NOT_FOUND", "Brand workspace not found.", 404);
  const row = await getD1()
    .prepare(
      "SELECT plan,version FROM brand_capabilities WHERE organization_id='org_tngo' AND channel_id=?",
    )
    .bind(channelId)
    .first<{ plan: "standard" | "premium"; version: number }>();
  const premium = row?.plan === "premium";
  return {
    channelId,
    plan: premium ? "premium" : "standard",
    version: row?.version ?? 0,
    featuredLimit: premium ? 12 : 3,
    productLimit: premium ? 12 : 3,
    source: row ? "owner_configuration" : "default",
  };
}
export async function getBrandCapabilitiesBySlug(slug: string) {
  const found = await channel("slug", slug);
  if (!found) fail("BRAND_CAPABILITY_CHANNEL_NOT_FOUND", "Brand workspace not found.", 404);
  return getBrandCapabilities(found.id);
}
export async function setBrandCapabilities(
  slug: string,
  actor: string,
  request: Request,
  input: unknown,
) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    fail("BRAND_CAPABILITY_INVALID", "Supply the plan, reason and current version.", 400);
  const body = input as Record<string, unknown>;
  if (
    Object.keys(body).some((k) => !["expectedVersion", "plan", "reason"].includes(k)) ||
    !Number.isSafeInteger(body.expectedVersion) ||
    Number(body.expectedVersion) < 0 ||
    (body.plan !== "standard" && body.plan !== "premium") ||
    typeof body.reason !== "string" ||
    /[\x00-\x1f\x7f]/.test(body.reason) ||
    body.reason.trim().length < 8 ||
    body.reason.trim().length > 400
  )
    fail("BRAND_CAPABILITY_INVALID", "Supply a valid plan, reason and current version.", 400);
  const found = await channel("slug", slug);
  if (!found) fail("BRAND_CAPABILITY_CHANNEL_NOT_FOUND", "Brand workspace not found.", 404);
  const db = getD1();
  const owner = await db
    .prepare(
      "SELECT id FROM organization_memberships WHERE organization_id='org_tngo' AND account_user_id=? AND status='active' AND role IN ('owner','platform_owner') LIMIT 1",
    )
    .bind(actorUserId())
    .first();
  if (!owner)
    fail(
      "BRAND_CAPABILITY_OWNER_REQUIRED",
      "An active TNGo owner must configure Brand capacity.",
      403,
    );
  const before = await getBrandCapabilities(found.id);
  const expected = Number(body.expectedVersion),
    plan = body.plan,
    reason = body.reason.trim(),
    now = new Date().toISOString();
  if (before.version !== expected)
    fail("BRAND_CAPABILITY_VERSION_CONFLICT", "Brand capacity changed. Refresh before saving.");
  const updatedBy = actor || actorUserId();
  const ownerGuard =
    "EXISTS(SELECT 1 FROM organization_memberships WHERE organization_id='org_tngo' AND account_user_id=? AND status='active' AND role IN ('owner','platform_owner'))";
  const write =
    expected === 0
      ? db
          .prepare(
            `INSERT INTO brand_capabilities(channel_id,organization_id,plan,version,updated_by,reason,created_at,updated_at,actor_account_user_id)
        SELECT ?,'org_tngo',?,1,?,?,?,?,? WHERE ${ownerGuard} ON CONFLICT(channel_id) DO NOTHING`,
          )
          .bind(found.id, plan, updatedBy, reason, now, now, actorUserId(), actorUserId())
      : db
          .prepare(
            `UPDATE brand_capabilities SET plan=?,version=version+1,updated_by=?,reason=?,updated_at=?,actor_account_user_id=?
        WHERE channel_id=? AND organization_id='org_tngo' AND version=? AND ${ownerGuard}`,
          )
          .bind(plan, updatedBy, reason, now, actorUserId(), found.id, expected, actorUserId());
  const audit = await channelAuditStatement(db, {
    actor,
    actorRole: "owner",
    channelId: found.id,
    request,
    action: "brand_capabilities.configured",
    entityType: "brand_capabilities",
    entityId: found.id,
    payload: {
      previousPlan: before.plan,
      plan,
      version: expected + 1,
      reason,
      billingChanged: false,
      publicationChanged: false,
    },
    guard: {
      clause:
        "changes()=1 AND EXISTS(SELECT 1 FROM brand_capabilities WHERE channel_id=? AND organization_id='org_tngo' AND version=? AND plan=? AND updated_by=? AND updated_at=?)",
      binds: [found.id, expected + 1, plan, updatedBy, now],
    },
  });
  const result = await db.batch([write, audit]);
  if (!wroteRow(result[0]))
    fail(
      "BRAND_CAPABILITY_VERSION_CONFLICT",
      "Brand capacity or owner access changed. Refresh before saving.",
    );
  return getBrandCapabilities(found.id);
}
