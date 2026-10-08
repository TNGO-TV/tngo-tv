import { getD1 } from "../../../../../../db";
import {
  CHANNEL_ARTWORK_SPECS,
  channelArtworkSpec,
  channelArtworkTemplatePath,
  isChannelArtworkSlot,
  isChannelLogoSlot,
  type ChannelArtworkSlot,
} from "../../../../../../lib/domain/channel-studio";
import {
  artworkFilenameMatches,
  inspectChannelArtwork,
  normalizeArtworkMimeType,
  safeChannelArtworkFilename,
} from "../../../../../../lib/server/channel-artwork";
import {
  BrandStudioInputError,
  brandStudioError,
  channelAuditStatement,
  requireBrandChannel,
} from "../../../../../../lib/server/brand-studio";
import { sha256Hex } from "../../../../../../lib/server/crypto";
import { apiError } from "../../../../../../lib/server/request";
import { getMediaBucket } from "../../../../../../lib/server/storage";

type RouteContext = { params: Promise<{ slug: string }> };

type ArtworkRow = {
  id: string;
  slot: ChannelArtworkSlot;
  width: number;
  height: number;
  altText: string;
  status: string;
  version: number;
  submittedBy: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  assetId: string;
  filename: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
};

const MAX_FORM_BYTES = Math.max(...CHANNEL_ARTWORK_SPECS.map((spec) => spec.maxBytes)) + 512 * 1024;

export async function GET(request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug);
  if (auth.response) return auth.response;

  const rows = await getD1()
    .prepare(`
      SELECT caa.id, caa.slot, caa.width, caa.height, caa.alt_text AS altText,
             caa.status, caa.version, caa.submitted_by AS submittedBy,
             caa.reviewed_by AS reviewedBy, caa.reviewed_at AS reviewedAt,
             caa.created_at AS createdAt, caa.updated_at AS updatedAt,
             ma.id AS assetId, ma.filename, ma.mime_type AS mimeType,
             ma.byte_size AS byteSize, ma.sha256
      FROM channel_artwork_assets caa
      JOIN media_assets ma
        ON ma.id = caa.asset_id AND ma.organization_id = caa.organization_id
      WHERE caa.organization_id = ? AND caa.channel_id = ?
      ORDER BY caa.slot ASC
    `)
    .bind(auth.principal.organizationId, auth.channel.id)
    .all<ArtworkRow>();

  return Response.json(
    {
      channel: { id: auth.channel.id, slug: auth.channel.slug, name: auth.channel.name },
      specs: CHANNEL_ARTWORK_SPECS.map((spec) => ({
        ...spec,
        templateUrl: channelArtworkTemplatePath(spec.slot),
      })),
      artwork: rows.results.map((row) => artworkResponse(row, auth.channel.slug)),
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_editor", { sameOrigin: true });
  if (auth.response) return auth.response;

  try {
    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_FORM_BYTES) {
      throw new BrandStudioInputError("ARTWORK_FORM_TOO_LARGE", "The artwork upload is too large.", 413);
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new BrandStudioInputError("INVALID_ARTWORK_FORM", "Upload one artwork file and select its slot.");
    }

    const slotValue = form.get("slot");
    const slot = typeof slotValue === "string" ? slotValue.trim() : "";
    if (!isChannelArtworkSlot(slot)) {
      throw new BrandStudioInputError("INVALID_ARTWORK_SLOT", "Choose a valid TNGO artwork slot.");
    }
    const spec = channelArtworkSpec(slot);
    if (!spec) throw new BrandStudioInputError("INVALID_ARTWORK_SLOT", "Choose a valid TNGO artwork slot.");

    const supplied = form.get("file");
    if (!(supplied instanceof File)) {
      throw new BrandStudioInputError("ARTWORK_FILE_REQUIRED", `Choose one ${spec.formatLabel} file.`);
    }
    if (supplied.size <= 0 || supplied.size > spec.maxBytes) {
      throw new BrandStudioInputError(
        "INVALID_ARTWORK_SIZE",
        `${spec.title} must be larger than zero bytes and no larger than ${formatMiB(spec.maxBytes)}.`,
        413,
      );
    }

    const bytes = await supplied.arrayBuffer();
    const inspected = inspectChannelArtwork(new Uint8Array(bytes));
    if (!inspected) {
      throw new BrandStudioInputError(
        "UNSUPPORTED_ARTWORK_BYTES",
        "The uploaded bytes must be a complete, non-animated PNG, JPEG or WebP image.",
      );
    }
    if (!spec.mimeTypes.some((mimeType) => mimeType === inspected.mimeType)) {
      throw new BrandStudioInputError("ARTWORK_FORMAT_NOT_ALLOWED", `${spec.title} requires ${spec.formatLabel}.`);
    }
    const suppliedMime = normalizeArtworkMimeType(supplied.type);
    if (suppliedMime && suppliedMime !== inspected.mimeType) {
      throw new BrandStudioInputError("ARTWORK_MIME_MISMATCH", "The file type does not match its uploaded bytes.");
    }
    if (!artworkFilenameMatches(supplied.name, inspected)) {
      throw new BrandStudioInputError("ARTWORK_EXTENSION_MISMATCH", "The filename extension does not match the image bytes.");
    }
    if (inspected.width !== spec.width || inspected.height !== spec.height) {
      throw new BrandStudioInputError(
        "ARTWORK_DIMENSIONS_MISMATCH",
        `${spec.title} must be exactly ${spec.width} × ${spec.height} pixels; this file is ${inspected.width} × ${inspected.height}.`,
      );
    }
    if (isChannelLogoSlot(slot) && (inspected.mimeType !== "image/png" || !inspected.hasAlpha)) {
      throw new BrandStudioInputError(
        "TRANSPARENT_LOGO_REQUIRED",
        "Authentic channel logos must be PNG files with transparency and no baked-in background or TNGO badge.",
      );
    }

    const altValue = form.get("altText");
    const suppliedAlt = typeof altValue === "string" ? altValue.trim().replace(/\s+/g, " ") : "";
    if (suppliedAlt.length > 240) {
      throw new BrandStudioInputError("ARTWORK_ALT_TEXT_TOO_LONG", "Artwork alternative text must be 240 characters or fewer.");
    }
    const altText = suppliedAlt || defaultAltText(auth.channel.name, slot, spec.title);
    const sha256 = await sha256Hex(bytes);
    const identitySha256 = await sha256Hex(
      `${auth.principal.organizationId}\0${auth.channel.id}\0${slot}\0${sha256}`,
    );
    const assetId = `asset_channel_artwork_${identitySha256.slice(0, 32)}`;
    const storageKey = `channel-artwork/${auth.principal.organizationId}/${safeKeySegment(auth.channel.id)}/${slot}/${sha256}.${inspected.extension}`;
    const filename = safeChannelArtworkFilename(supplied.name, inspected.extension);
    const db = getD1();

    const existingAsset = await db
      .prepare(`
        SELECT status, archive_provider AS archiveProvider,
               storage_key AS storageKey, mime_type AS mimeType,
               byte_size AS byteSize, sha256
        FROM media_assets
        WHERE id = ? AND organization_id = ?
        LIMIT 1
      `)
      .bind(assetId, auth.principal.organizationId)
      .first<{
        status: string;
        archiveProvider: string;
        storageKey: string;
        mimeType: string;
        byteSize: number;
        sha256: string;
      }>();
    if (
      existingAsset &&
      (existingAsset.status !== "ready" || existingAsset.archiveProvider !== "r2_owned" ||
        existingAsset.storageKey !== storageKey || existingAsset.mimeType !== inspected.mimeType ||
        Number(existingAsset.byteSize) !== bytes.byteLength || existingAsset.sha256 !== sha256)
    ) {
      return apiError("ARTWORK_ASSET_CONFLICT", "The private artwork asset could not be reconciled.", 409);
    }

    const bucket = getMediaBucket();
    const archived = await bucket.head(storageKey);
    if (archived && archived.size !== bytes.byteLength) {
      return apiError("ARTWORK_ARCHIVE_CONFLICT", "The private artwork archive could not be reconciled.", 409);
    }
    if (!archived) {
      const stored = await bucket.put(storageKey, bytes, {
        httpMetadata: { contentType: inspected.mimeType, cacheControl: "private, no-store" },
        customMetadata: {
          organization: auth.principal.organizationId,
          channel: auth.channel.id,
          slot,
          sha256,
          reviewStatus: "pending_review",
          visualPolicy: "no_baked_play_photo_or_verified_badge",
        },
      });
      if (stored.size !== bytes.byteLength) {
        return apiError("ARTWORK_ARCHIVE_INCOMPLETE", "The private artwork archive did not validate.", 503);
      }
    }

    const current = await readArtworkBySlot(db, auth.principal.organizationId, auth.channel.id, slot);
    const replayed = Boolean(
      current && current.assetId === assetId && current.altText === altText && current.status === "pending_review",
    );
    if (!replayed) {
      const now = new Date().toISOString();
      const audit = await channelAuditStatement(db, {
        actor: auth.principal.actor,
        actorRole: auth.channel.role,
        channelId: auth.channel.id,
        action: "channel_artwork.submitted",
        entityType: "channel_artwork_asset",
        entityId: current?.id ?? assetId,
        request,
        payload: {
          slot,
          assetId,
          filename,
          mimeType: inspected.mimeType,
          byteSize: bytes.byteLength,
          width: inspected.width,
          height: inspected.height,
          sha256,
          status: "pending_review",
          automaticPublish: false,
        },
      });
      await db.batch([
        db
          .prepare(`
            INSERT OR IGNORE INTO media_assets
              (id, organization_id, kind, status, archive_provider, storage_key,
               filename, mime_type, byte_size, sha256, created_by, created_at, updated_at)
            VALUES (?, ?, 'channel_artwork', 'ready', 'r2_owned', ?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .bind(
            assetId,
            auth.principal.organizationId,
            storageKey,
            filename,
            inspected.mimeType,
            bytes.byteLength,
            sha256,
            auth.principal.actor,
            now,
            now,
          ),
        db
          .prepare(`
            INSERT INTO channel_artwork_assets
              (id, organization_id, channel_id, slot, asset_id, width, height,
               alt_text, status, submitted_by, reviewed_by, reviewed_at,
               version, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_review', ?, NULL, NULL, 1, ?, ?)
            ON CONFLICT(channel_id, slot) DO UPDATE SET
              asset_id = excluded.asset_id,
              width = excluded.width,
              height = excluded.height,
              alt_text = excluded.alt_text,
              submitted_by = excluded.submitted_by,
              status = 'pending_review',
              reviewed_by = NULL,
              reviewed_at = NULL,
              version = channel_artwork_assets.version + 1,
              updated_at = excluded.updated_at
            WHERE channel_artwork_assets.organization_id = excluded.organization_id
          `)
          .bind(
            `channel_artwork_${crypto.randomUUID()}`,
            auth.principal.organizationId,
            auth.channel.id,
            slot,
            assetId,
            inspected.width,
            inspected.height,
            altText,
            auth.principal.actor,
            now,
            now,
          ),
        audit,
      ]);
    }

    const artwork = await readArtworkBySlot(db, auth.principal.organizationId, auth.channel.id, slot);
    if (!artwork) return apiError("ARTWORK_SAVE_FAILED", "The private artwork record was not saved.", 500);
    return Response.json(
      { artwork: artworkResponse(artwork, auth.channel.slug), replayed },
      {
        status: current ? 200 : 201,
        headers: { "cache-control": "private, no-store" },
      },
    );
  } catch (reason) {
    return brandStudioError(reason);
  }
}

async function readArtworkBySlot(
  db: D1Database,
  organizationId: string,
  channelId: string,
  slot: ChannelArtworkSlot,
) {
  return db
    .prepare(`
      SELECT caa.id, caa.slot, caa.width, caa.height, caa.alt_text AS altText,
             caa.status, caa.version, caa.submitted_by AS submittedBy,
             caa.reviewed_by AS reviewedBy, caa.reviewed_at AS reviewedAt,
             caa.created_at AS createdAt, caa.updated_at AS updatedAt,
             ma.id AS assetId, ma.filename, ma.mime_type AS mimeType,
             ma.byte_size AS byteSize, ma.sha256
      FROM channel_artwork_assets caa
      JOIN media_assets ma
        ON ma.id = caa.asset_id AND ma.organization_id = caa.organization_id
      WHERE caa.organization_id = ? AND caa.channel_id = ? AND caa.slot = ?
      LIMIT 1
    `)
    .bind(organizationId, channelId, slot)
    .first<ArtworkRow>();
}

function artworkResponse(row: ArtworkRow, slug: string) {
  return {
    ...row,
    byteSize: Number(row.byteSize),
    previewUrl: `/api/brand-studio/channels/${encodeURIComponent(slug)}/artwork/${encodeURIComponent(row.slot)}`,
  };
}

function defaultAltText(channelName: string, slot: ChannelArtworkSlot, title: string) {
  if (isChannelLogoSlot(slot)) return `${channelName} authentic logo`;
  return `${channelName} ${title.toLowerCase()}`;
}

function safeKeySegment(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120) || "channel";
}

function formatMiB(bytes: number) {
  return `${Math.round(bytes / 1024 / 1024)} MiB`;
}
