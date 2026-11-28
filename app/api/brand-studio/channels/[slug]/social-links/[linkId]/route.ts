import { logError } from "../../../../../../../lib/server/log";
import { actorUserId } from "../../../../../../../lib/server/request";
import {
  socialMutationAuthority,
  socialMutationAssertion,
} from "../../../../../../../lib/server/channel-social-mutations";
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
  const accountUserId = actorUserId(request);

  try {
    const payload = await readBoundedJson<ReviewInput>(request);
    const visibility = payload.visibility?.trim() ?? "";
    const expectedVersion = Number(payload.version);
    if (!new Set(["public", "hidden"]).has(visibility)) {
      throw new BrandStudioInputError(
        "SOCIAL_REVIEW_INVALID",
        "Choose public or hidden for this profile link.",
      );
    }
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
      throw new BrandStudioInputError(
        "SOCIAL_VERSION_REQUIRED",
        "Refresh this link before reviewing it.",
        409,
      );
    }

    const now = new Date().toISOString();
    const db = getD1();
    const mutationToken = crypto.randomUUID();
    const authority = socialMutationAuthority(
      auth.channel.id,
      auth.principal.actor,
      "owner",
      accountUserId,
    );
    const action =
      visibility === "public" ? "channel_social_link.approved" : "channel_social_link.hidden";
    const audit = await channelAuditStatement(db, {
      actor: auth.principal.actor,
      actorRole: "owner",
      channelId: auth.channel.id,
      action,
      entityType: "channel_social_link",
      entityId: linkId,
      request,
      payload: { visibility, reviewedVersion: expectedVersion, mutationToken },
      guard: {
        clause: `changes()=1 AND EXISTS (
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
      db
        .prepare(
          `
        UPDATE channel_social_links
        SET visibility = ?, version = version + 1, updated_by = ?, updated_at = ?
        WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
          AND version = ? AND visibility IN ('draft', 'pending_review', 'public', 'hidden')
          AND ${authority.clause}
      `,
        )
        .bind(
          visibility,
          auth.principal.actor,
          now,
          linkId,
          auth.channel.id,
          expectedVersion,
          ...authority.binds,
        ),
      audit,
      socialMutationAssertion(db, {
        channelId: auth.channel.id,
        actor: auth.principal.actor,
        linkId,
        version: expectedVersion + 1,
        visibility,
        at: now,
        action,
        mutationToken,
        authority,
      }),
    ]);
    if (
      Number(results[0]?.meta.changes ?? 0) !== 1 ||
      Number(results[1]?.meta.changes ?? 0) !== 1
    ) {
      throw new BrandStudioInputError(
        "SOCIAL_VERSION_CONFLICT",
        "This profile link changed or is outside the channel. Refresh before reviewing it.",
        409,
      );
    }
    return Response.json(
      { socialLink: { id: linkId, visibility, version: expectedVersion + 1 } },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    if (
      reason instanceof Error &&
      /malformed JSON|social mutation conflict/i.test(reason.message)
    ) {
      const failureResponse = brandStudioError(
        new BrandStudioInputError(
          "SOCIAL_VERSION_CONFLICT",
          "This profile link or owner access changed. Refresh before reviewing.",
          409,
        ),
      );
      if (
        failureResponse.status >= 500 &&
        !request.signal.aborted &&
        !(
          reason instanceof Error &&
          (reason.name === "AbortError" || reason.name === "SyntaxError")
        )
      )
        logError("studio.social-links.patch", reason, { request, status: failureResponse.status });
      return failureResponse;
    }
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.social-links.patch", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}
