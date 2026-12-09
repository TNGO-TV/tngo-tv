import { logError } from "../../../../../../lib/server/log";
import { readImageInfo } from "../../../../../../lib/domain/news-image";
import { uploadStandardProblem } from "../../../../../../lib/domain/upload-standard";
import { vettedFlareChannel } from "../../../../../../lib/server/brand-flares";
import {
  BrandStudioInputError,
  brandStudioError,
  requireBrandChannel,
} from "../../../../../../lib/server/brand-studio";
import { getD1 } from "../../../../../../db";
import { getMediaBucket } from "../../../../../../lib/server/storage";

// A full-quality PNG at twice TNGO's Flare size (2160x2700) runs to about 11 MB.
const maxBytes = 25 * 1024 * 1024;

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await context.params;
    const auth = await requireBrandChannel(request, slug, "brand_admin", { sameOrigin: true });
    if (auth.response) return auth.response;
    if (
      !vettedFlareChannel(auth.channel) &&
      !(
        auth.channel.channelType === "creator" &&
        auth.channel.verificationStatus === "verified" &&
        auth.channel.publishingStatus === "active"
      )
    ) {
      throw new BrandStudioInputError(
        "FLARE_REVIEW_REQUIRED",
        "Only a vetted business can post a Flare. Academy course videos still wait for TNGO review.",
        403,
      );
    }
    const form = await request.formData();
    const body = String(form.get("body") ?? "")
      .trim()
      .replace(/\s+/g, " ");
    const alt = String(form.get("alt") ?? "")
      .trim()
      .replace(/\s+/g, " ");
    const rights = form.get("rightsConfirmed");
    const file = form.get("file");
    if (rights !== "on" && rights !== "true") {
      throw new BrandStudioInputError(
        "FLARE_RIGHTS_REQUIRED",
        "Tick the rights box before this Flare can go on the brand page.",
      );
    }
    if (body.length < 1 || body.length > 500) {
      throw new BrandStudioInputError(
        "FLARE_MESSAGE_REQUIRED",
        "Write a message of 500 characters or fewer.",
      );
    }
    if (alt.length < 1 || alt.length > 200) {
      throw new BrandStudioInputError(
        "FLARE_ALT_REQUIRED",
        "Describe the photo in 200 characters or fewer.",
      );
    }
    if (!(file instanceof File) || file.size <= 0 || file.size > maxBytes) {
      throw new BrandStudioInputError(
        "FLARE_PHOTO_REQUIRED",
        "Choose one JPG, PNG or WebP photo under 25 MB.",
        413,
      );
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const info = readImageInfo(bytes);
    const problem = uploadStandardProblem("flare", info?.width ?? null, info?.height ?? null);
    if (!info || !["image/jpeg", "image/png"].includes(info.type) || problem)
      throw new BrandStudioInputError(
        "FLARE_PHOTO_REJECTED",
        problem ?? "Flares must be JPG or PNG photos.",
      );
    const id = `flare_${crypto.randomUUID().replaceAll("-", "")}`;
    const imageKey = `flares/org_tngo/${auth.channel.id}/${id}`;
    const now = new Date().toISOString();
    await getMediaBucket().put(imageKey, bytes, { httpMetadata: { contentType: info.type } });
    const db = getD1();
    await db.batch([
      db
        .prepare(
          `
      INSERT INTO brand_flares
        (id, organization_id, channel_id, body, image_key, image_width, image_height, image_alt, rights_confirmed, status, created_by, created_at)
      VALUES (?, 'org_tngo', ?, ?, ?, ?, ?, ?, 1,
        CASE WHEN EXISTS(SELECT 1 FROM channels WHERE id=? AND organization_id='org_tngo' AND trusted_publisher=1 AND channel_type IN ('manufacturer','business')) THEN 'live' ELSE 'removed' END, ?, ?)
    `,
        )
        .bind(
          id,
          auth.channel.id,
          body,
          imageKey,
          info.width,
          info.height,
          alt,
          auth.channel.id,
          auth.principal.actor,
          now,
        ),
      db
        .prepare(
          `INSERT INTO studio_flare_reviews(flare_id,organization_id,channel_id,status)
      SELECT id,organization_id,channel_id,CASE WHEN status='live' THEN 'approved' ELSE 'pending' END FROM brand_flares WHERE id=? AND channel_id=?`,
        )
        .bind(id, auth.channel.id),
    ]);
    const saved = await db
      .prepare("SELECT status FROM brand_flares WHERE id=? AND channel_id=?")
      .bind(id, auth.channel.id)
      .first<{ status: string }>();
    return Response.json(
      { id, status: saved?.status === "live" ? "live" : "pending_review" },
      { status: 201, headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && reason.name === "AbortError")
    )
      logError("studio.flares.post", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}
