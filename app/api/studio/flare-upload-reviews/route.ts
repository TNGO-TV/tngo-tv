import { actorUserId } from "../../../../lib/server/request";
import { logError } from "../../../../lib/server/log";
import { getD1 } from "../../../../db";
import { requireStudioOwner } from "../../../../lib/server/studio";
import {
  REMOVAL_REASON_REQUIRED,
  contentCheckState,
  isContentCheckOutcome,
  storedReviewStatus,
} from "../../../../lib/domain/content-check";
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
    {
      items: rows.results.map((item) => ({
        ...item,
        status: contentCheckState(item.status as string),
      })),
    },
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
    if (!isContentCheckOutcome(body.status))
      throw new BrandStudioInputError("REVIEW_INVALID", "Clear it or remove it as illegal.");
    const outcome = body.status;
    const note = typeof body.note === "string" ? body.note.trim() : "";
    if (note.length > 2000 || (outcome === "removed" && !note))
      throw new BrandStudioInputError("REVIEW_NOTE_REQUIRED", REMOVAL_REASON_REQUIRED);
    if (!Number.isSafeInteger(body.version) || Number(body.version) < 1)
      throw new BrandStudioInputError("REVIEW_VERSION_REQUIRED", "Refresh this review.", 409);
    const db = getD1();
    const now = new Date().toISOString();
    const results = await db.batch([
      db
        .prepare(
          `UPDATE studio_flare_reviews SET status=?,note=?,version=version+1,reviewed_by=?,reviewed_at=?
        WHERE flare_id=? AND organization_id=? AND version=?
        AND EXISTS(SELECT 1 FROM organization_memberships WHERE organization_id=? AND account_user_id=? AND status='active' AND role IN ('owner','platform_owner'))`,
        )
        .bind(
          storedReviewStatus(outcome),
          note,
          auth.actor,
          now,
          body.mediaId,
          auth.organizationId,
          body.version,
          auth.organizationId,
          actorUserId(),
        ),
      db
        .prepare(
          `UPDATE brand_flares SET status=?,removed_at=? WHERE id=? AND organization_id=? AND rights_confirmed=1
        AND changes()=1 AND EXISTS(SELECT 1 FROM studio_flare_reviews review WHERE review.flare_id=brand_flares.id AND review.channel_id=brand_flares.channel_id
          AND review.organization_id=brand_flares.organization_id AND review.version=? AND review.reviewed_by=? AND review.reviewed_at=?)`,
        )
        .bind(
          outcome === "cleared" ? "live" : "removed",
          outcome === "cleared" ? null : now,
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
      { status: outcome, version: Number(body.version) + 1 },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && error.name === "AbortError")
    )
      logError("studio.flare-upload-reviews.post", error, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}
