import { logError } from "../../../../../../../lib/server/log";
import {
  BrandStudioInputError,
  brandStudioError,
  requireBrandChannel,
} from "../../../../../../../lib/server/brand-studio";
import { getD1 } from "../../../../../../../db";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ slug: string; flareId: string }> },
) {
  try {
    const { slug, flareId } = await context.params;
    const auth = await requireBrandChannel(request, slug, "brand_admin", { sameOrigin: true });
    if (auth.response) return auth.response;
    if (!/^flare_[a-f0-9]{32}$/.test(flareId)) {
      throw new BrandStudioInputError("FLARE_NOT_FOUND", "That Flare was not found.", 404);
    }
    const now = new Date().toISOString();
    const result = await getD1()
      .prepare(
        `
      UPDATE brand_flares
      SET status = 'removed', removed_at = ?
      WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ? AND status = 'live'
    `,
      )
      .bind(now, flareId, auth.channel.id)
      .run();
    if (!result.meta.changes)
      throw new BrandStudioInputError("FLARE_NOT_FOUND", "That Flare was not found.", 404);
    return Response.json(
      { id: flareId, status: "removed" },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.flares.delete", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}
