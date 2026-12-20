import { actorUserId } from "../../../../../../lib/server/request";
import { getD1 } from "../../../../../../db";
import {
  BrandStudioInputError,
  brandStudioError,
  channelAuditStatement,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../lib/server/brand-studio";

/** TNGO's owner switches Zin.Zan on or off for one brand (channels.zinzan_enabled). */
export async function PATCH(request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await context.params;
    const auth = await requireBrandChannel(request, slug, "owner", { sameOrigin: true });
    if (auth.response) return auth.response;
    const body = await readBoundedJson<{ enabled?: unknown }>(request);
    if (typeof body.enabled !== "boolean")
      throw new BrandStudioInputError("ZINZAN_INVALID", "Switch Zin.Zan on or off.");
    if (auth.channel.channelType !== "manufacturer")
      throw new BrandStudioInputError("ZINZAN_CHANNEL_INVALID", "Select a brand.");
    const db = getD1();
    const update = db
      .prepare(
        `UPDATE channels SET zinzan_enabled=?,version=version+1,updated_at=?
      WHERE id=? AND organization_id=? AND channel_type='manufacturer'
      AND EXISTS(SELECT 1 FROM organization_memberships WHERE organization_id=? AND account_user_id=? AND status='active' AND role IN ('owner','platform_owner'))`,
      )
      .bind(
        body.enabled ? 1 : 0,
        new Date().toISOString(),
        auth.channel.id,
        auth.principal.organizationId,
        auth.principal.organizationId,
        actorUserId(),
      );
    const audit = await channelAuditStatement(db, {
      actor: auth.principal.actor,
      actorRole: "owner",
      channelId: auth.channel.id,
      action: "channel.zinzan_access_changed",
      entityType: "channel",
      entityId: auth.channel.id,
      request,
      payload: { enabled: body.enabled },
      guard: { clause: "changes()=1", binds: [] },
    });
    const results = await db.batch([update, audit]);
    if (!results[0]?.meta.changes)
      throw new BrandStudioInputError("ZINZAN_ACCESS_CHANGED", "Refresh owner access.", 409);
    return Response.json(
      { enabled: body.enabled },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return brandStudioError(error);
  }
}
