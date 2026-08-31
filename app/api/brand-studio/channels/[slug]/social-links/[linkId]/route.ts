import { getD1 } from "../../../../../../../db";
import {
  BrandStudioInputError,
  brandStudioError,
  channelAuditStatement,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../../lib/server/brand-studio";

type RouteContext = { params: Promise<{ slug: string; linkId: string }> };
type ReviewInput = { visibility?: string; version?: number };

export async function PATCH(request: Request, context: RouteContext) {
  const { slug, linkId } = await context.params;
  const auth = await requireBrandChannel(request, slug, "owner", { sameOrigin: true });
  if (auth.response) return auth.response;

  try {
    const payload = await readBoundedJson<ReviewInput>(request);
    const visibility = payload.visibility?.trim() ?? "";
    const expectedVersion = Number(payload.version);
    if (!new Set(["public", "hidden"]).has(visibility)) {
      throw new BrandStudioInputError("SOCIAL_REVIEW_INVALID", "Choose public or hidden for this profile link.");
    }
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
      throw new BrandStudioInputError("SOCIAL_VERSION_REQUIRED", "Refresh this link before reviewing it.", 409);
    }

    const now = new Date().toISOString();
    const db = getD1();
    const audit = await channelAuditStatement(db, {
      actor: auth.principal.actor,
      actorRole: "owner",
      channelId: auth.channel.id,
      action: visibility === "public" ? "channel_social_link.approved" : "channel_social_link.hidden",
      entityType: "channel_social_link",
      entityId: linkId,
      request,
      payload: { visibility, reviewedVersion: expectedVersion },
      guard: {
        clause: `EXISTS (
          SELECT 1 FROM channel_social_links
          WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
            AND visibility = ? AND version = ? AND updated_by = ? AND updated_at = ?
        )`,
        binds: [
          linkId,
          auth.channel.id,
          visibility,
          expectedVersion + 1,
          auth.principal.actor,
          now,
        ],
      },
    });
    const results = await db.batch([
      db.prepare(`
        UPDATE channel_social_links
        SET visibility = ?, version = version + 1, updated_by = ?, updated_at = ?
        WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
          AND version = ? AND visibility IN ('draft', 'pending_review', 'public', 'hidden')
      `)
      .bind(
        visibility,
        auth.principal.actor,
        now,
        linkId,
        auth.channel.id,
        expectedVersion,
      ),
      audit,
    ]);
    if (
      Number(results[0]?.meta.changes ?? 0) !== 1 ||
      Number(results[1]?.meta.changes ?? 0) !== 1
    ) {
      throw new BrandStudioInputError(
        "SOCIAL_VERSION_CONFLICT",
        "This profile link changed or is outside the brand channel. Refresh before reviewing it.",
        409,
      );
    }
    return Response.json(
      { socialLink: { id: linkId, visibility, version: expectedVersion + 1 } },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    return brandStudioError(reason);
  }
}
