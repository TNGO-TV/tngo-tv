import { actorUserId } from "../../../../../../lib/server/request";
import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import {
  BrandStudioInputError,
  brandStudioError,
  channelAuditStatement,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../lib/server/brand-studio";

export async function PATCH(request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await context.params;
    const auth = await requireBrandChannel(request, slug, "owner", { sameOrigin: true });
    if (auth.response) return auth.response;
    const body = await readBoundedJson<{ trusted?: unknown }>(request);
    if (typeof body.trusted !== "boolean")
      throw new BrandStudioInputError("TRUST_INVALID", "Choose a trust setting.");
    if (!["manufacturer", "business"].includes(auth.channel.channelType))
      throw new BrandStudioInputError("TRUST_CHANNEL_INVALID", "Select a brand or business.");
    const db = getD1();
    const update = db
      .prepare(
        `UPDATE channels SET trusted_publisher=?,version=version+1,updated_at=?
      WHERE id=? AND organization_id=? AND channel_type IN ('manufacturer','business')
      AND EXISTS(SELECT 1 FROM organization_memberships WHERE organization_id=? AND account_user_id=? AND status='active' AND role IN ('owner','platform_owner'))`,
      )
      .bind(
        body.trusted ? 1 : 0,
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
      action: "channel.publisher_trust_changed",
      entityType: "channel",
      entityId: auth.channel.id,
      request,
      payload: { trusted: body.trusted },
      guard: { clause: "changes()=1", binds: [] },
    });
    const results = await db.batch([update, audit]);
    if (!results[0]?.meta.changes)
      throw new BrandStudioInputError("TRUST_ACCESS_CHANGED", "Refresh owner access.", 409);
    return Response.json(
      { trusted: body.trusted },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && error.name === "AbortError")
    )
      logError("studio.trust.patch", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}
