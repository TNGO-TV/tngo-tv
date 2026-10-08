import { getD1 } from "../../../../../../../db";
import { isChannelArtworkSlot } from "../../../../../../../lib/domain/channel-studio";
import {
  BrandStudioInputError,
  brandStudioError,
  channelAuditStatement,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../../lib/server/brand-studio";
import { apiError } from "../../../../../../../lib/server/request";
import { getMediaBucket } from "../../../../../../../lib/server/storage";

type RouteContext = { params: Promise<{ slug: string; slot: string }> };

export async function GET(request: Request, context: RouteContext) {
  const { slug, slot } = await context.params;
  const auth = await requireBrandChannel(request, slug);
  if (auth.response) return auth.response;
  if (!isChannelArtworkSlot(slot)) {
    return apiError("ARTWORK_NOT_FOUND", "The channel artwork was not found.", 404);
  }

  const asset = await getD1()
    .prepare(`
      SELECT ma.storage_key AS storageKey, ma.filename, ma.mime_type AS mimeType,
             ma.byte_size AS byteSize, ma.sha256
      FROM channel_artwork_assets caa
      JOIN media_assets ma
        ON ma.id = caa.asset_id AND ma.organization_id = caa.organization_id
      WHERE caa.organization_id = ? AND caa.channel_id = ? AND caa.slot = ?
        AND caa.status IN ('pending_review', 'approved', 'hidden')
        AND ma.kind = 'channel_artwork' AND ma.archive_provider = 'r2_owned'
        AND ma.status = 'ready' AND ma.storage_key IS NOT NULL
      LIMIT 1
    `)
    .bind(auth.principal.organizationId, auth.channel.id, slot)
    .first<{
      storageKey: string;
      filename: string;
      mimeType: string;
      byteSize: number;
      sha256: string;
    }>();
  if (!asset) return apiError("ARTWORK_NOT_FOUND", "The channel artwork was not found.", 404);

  const object = await getMediaBucket().get(asset.storageKey);
  if (!object || object.size !== Number(asset.byteSize)) {
    return apiError("ARTWORK_ARCHIVE_UNAVAILABLE", "The private artwork archive is unavailable.", 503);
  }

  return new Response(object.body, {
    headers: {
      "cache-control": "private, no-store",
      "content-disposition": `inline; filename="${safeHeaderFilename(asset.filename)}"`,
      "content-length": String(object.size),
      "content-type": asset.mimeType,
      etag: object.httpEtag,
      "x-content-type-options": "nosniff",
      "x-tngo-content-sha256": asset.sha256,
    },
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  const { slug, slot } = await context.params;
  const auth = await requireBrandChannel(request, slug, "owner", { sameOrigin: true });
  if (auth.response) return auth.response;

  try {
    if (!isChannelArtworkSlot(slot)) {
      throw new BrandStudioInputError("ARTWORK_NOT_FOUND", "The channel artwork was not found.", 404);
    }
    const payload = await readBoundedJson<{ status?: string; expectedVersion?: number }>(request);
    if (payload.status !== "approved" && payload.status !== "hidden") {
      throw new BrandStudioInputError(
        "INVALID_ARTWORK_REVIEW_STATUS",
        "Artwork review status must be approved or hidden.",
      );
    }
    const expectedVersion = Number(payload.expectedVersion);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
      throw new BrandStudioInputError(
        "ARTWORK_VERSION_REQUIRED",
        "Refresh this artwork before reviewing it.",
        409,
      );
    }

    const db = getD1();
    const artwork = await db
      .prepare(`
        SELECT id, status, version, asset_id AS assetId
        FROM channel_artwork_assets
        WHERE organization_id = ? AND channel_id = ? AND slot = ?
        LIMIT 1
      `)
      .bind(auth.principal.organizationId, auth.channel.id, slot)
      .first<{ id: string; status: string; version: number; assetId: string }>();
    if (!artwork) {
      throw new BrandStudioInputError("ARTWORK_NOT_FOUND", "The channel artwork was not found.", 404);
    }
    if (Number(artwork.version) !== expectedVersion) {
      throw new BrandStudioInputError(
        "ARTWORK_VERSION_CONFLICT",
        "This artwork changed. Refresh before reviewing it.",
        409,
      );
    }

    const now = new Date().toISOString();
    const nextVersion = expectedVersion + 1;
    const audit = await channelAuditStatement(db, {
      actor: auth.principal.actor,
      actorRole: "owner",
      channelId: auth.channel.id,
      action: payload.status === "approved" ? "channel_artwork.owner_approved" : "channel_artwork.owner_hidden",
      entityType: "channel_artwork_asset",
      entityId: artwork.id,
      request,
      payload: {
        slot,
        assetId: artwork.assetId,
        previousStatus: artwork.status,
        status: payload.status,
        version: nextVersion,
        automaticPublish: false,
        ...(payload.status === "hidden" ? { revocationScope: "all_approved_slot_revisions" } : {}),
      },
      guard: {
        clause: `EXISTS (
          SELECT 1 FROM channel_artwork_assets
          WHERE id = ? AND organization_id = ? AND channel_id = ? AND slot = ?
            AND status = ? AND version = ? AND reviewed_by = ? AND reviewed_at = ?
        )`,
        binds: [
          artwork.id,
          auth.principal.organizationId,
          auth.channel.id,
          slot,
          payload.status,
          nextVersion,
          auth.principal.actor,
          now,
        ],
      },
    });
    const results = await db.batch([
      db
        .prepare(`
          UPDATE channel_artwork_assets
          SET status = ?, reviewed_by = ?, reviewed_at = ?,
              version = version + 1, updated_at = ?
          WHERE id = ? AND organization_id = ? AND channel_id = ? AND slot = ?
            AND version = ?
        `)
        .bind(
          payload.status,
          auth.principal.actor,
          now,
          now,
          artwork.id,
          auth.principal.organizationId,
          auth.channel.id,
          slot,
          expectedVersion,
        ),
      audit,
    ]);
    if (
      Number(results[0]?.meta.changes ?? 0) !== 1 ||
      Number(results[1]?.meta.changes ?? 0) !== 1
    ) {
      throw new BrandStudioInputError(
        "ARTWORK_VERSION_CONFLICT",
        "This artwork changed. Refresh before reviewing it.",
        409,
      );
    }

    return Response.json(
      {
        artwork: {
          id: artwork.id,
          slot,
          assetId: artwork.assetId,
          status: payload.status,
          version: nextVersion,
          reviewedBy: auth.principal.actor,
          reviewedAt: now,
        },
        publication: { automatic: false, state: "not_published" },
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    return brandStudioError(reason);
  }
}

function safeHeaderFilename(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 160) || "channel-artwork";
}
