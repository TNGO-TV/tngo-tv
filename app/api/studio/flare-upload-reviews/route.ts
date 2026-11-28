import { logError } from "../../../../lib/server/log";
import { getD1 } from "../../../../db";
import { requireStudioOwner } from "../../../../lib/server/studio";
import {
  BrandStudioInputError,
  brandStudioError,
  readBoundedJson,
} from "../../../../lib/server/brand-studio";
export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const rows = await getD1()
    .prepare(
      `SELECT flare.id,flare.body AS title,channel.name AS channelName,review.status,review.note,review.version
    FROM studio_flare_reviews review JOIN brand_flares flare ON flare.id=review.flare_id AND flare.channel_id=review.channel_id AND flare.organization_id=review.organization_id
    JOIN channels channel ON channel.id=flare.channel_id AND channel.organization_id=flare.organization_id
    WHERE review.organization_id=? ORDER BY flare.created_at DESC LIMIT 200`,
    )
    .bind(auth.organizationId)
    .all();
  return Response.json(
    { items: rows.results },
    { headers: { "cache-control": "private, no-store" } },
  );
}
export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const body = await readBoundedJson<{
      mediaId?: unknown;
      status?: unknown;
      note?: unknown;
      version?: unknown;
    }>(request);
    if (typeof body.mediaId !== "string" || !/^flare_[a-f0-9]{32}$/.test(body.mediaId))
      throw new BrandStudioInputError("FLARE_INVALID", "Select a Flare.");
    if (body.status !== "approved" && body.status !== "changes_requested")
      throw new BrandStudioInputError("REVIEW_INVALID", "Choose a review decision.");
    const note = typeof body.note === "string" ? body.note.trim() : "";
    if (note.length > 2000 || (body.status === "changes_requested" && !note))
      throw new BrandStudioInputError("REVIEW_NOTE_REQUIRED", "Add a note.");
    if (!Number.isSafeInteger(body.version) || Number(body.version) < 1)
      throw new BrandStudioInputError("REVIEW_VERSION_REQUIRED", "Refresh this review.", 409);
    const db = getD1();
    const now = new Date().toISOString();
    const results = await db.batch([
      db
        .prepare(
          `UPDATE studio_flare_reviews SET status=?,note=?,version=version+1,reviewed_by=?,reviewed_at=?
        WHERE flare_id=? AND organization_id=? AND version=?
        AND EXISTS(SELECT 1 FROM organization_memberships WHERE organization_id=? AND user_email=? AND status='active' AND role IN ('owner','platform_owner'))`,
        )
        .bind(
          body.status,
          note,
          auth.actor,
          now,
          body.mediaId,
          auth.organizationId,
          body.version,
          auth.organizationId,
          auth.actor,
        ),
      db
        .prepare(
          `UPDATE brand_flares SET status=?,removed_at=? WHERE id=? AND organization_id=? AND rights_confirmed=1
        AND changes()=1 AND EXISTS(SELECT 1 FROM studio_flare_reviews review WHERE review.flare_id=brand_flares.id AND review.channel_id=brand_flares.channel_id
          AND review.organization_id=brand_flares.organization_id AND review.version=? AND review.reviewed_by=? AND review.reviewed_at=?)`,
        )
        .bind(
          body.status === "approved" ? "live" : "removed",
          body.status === "approved" ? null : now,
          body.mediaId,
          auth.organizationId,
          Number(body.version) + 1,
          auth.actor,
          now,
        ),
    ]);
    if (!results[0]?.meta.changes)
      throw new BrandStudioInputError("REVIEW_CONFLICT", "Flare or review changed. Refresh.", 409);
    return Response.json(
      { status: body.status, version: Number(body.version) + 1 },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.flare-upload-reviews.post", error, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}
