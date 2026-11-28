import { logError } from "../../../../../../lib/server/log";
import {
  artworkMutationAuthority,
  artworkMutationAssertion,
} from "../../../../../../lib/server/channel-artwork-mutations";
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
import { apiError, actorUserId } from "../../../../../../lib/server/request";
import { getMediaBucket } from "../../../../../../lib/server/storage";

import { retainImage } from "../../../../../../lib/server/retained-image";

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
    .prepare(
      `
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
    `,
    )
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
  const accountUserId = actorUserId(request);

  try {
    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_FORM_BYTES) {
      throw new BrandStudioInputError(
        "ARTWORK_FORM_TOO_LARGE",
        "The artwork upload is too large.",
        413,
      );
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new BrandStudioInputError(
        "INVALID_ARTWORK_FORM",
        "Upload one artwork file and select its slot.",
      );
    }

    const slotValue = form.get("slot");
    const slot = typeof slotValue === "string" ? slotValue.trim() : "";
    if (!isChannelArtworkSlot(slot)) {
      throw new BrandStudioInputError("INVALID_ARTWORK_SLOT", "Choose a valid TNGO artwork slot.");
    }
    const revision = form.get("expectedVersion");
    const expectedVersion =
      typeof revision === "string" && /^[0-9]+$/.test(revision) ? Number(revision) : NaN;
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0) {
      throw new BrandStudioInputError(
        "ARTWORK_VERSION_REQUIRED",
        "Refresh this artwork before replacing it.",
        409,
      );
    }
    const spec = channelArtworkSpec(slot);
    if (!spec)
      throw new BrandStudioInputError("INVALID_ARTWORK_SLOT", "Choose a valid TNGO artwork slot.");

    const supplied = form.get("file");
    if (!(supplied instanceof File)) {
      throw new BrandStudioInputError(
        "ARTWORK_FILE_REQUIRED",
        `Choose one ${spec.formatLabel} file.`,
      );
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
      throw new BrandStudioInputError(
        "ARTWORK_FORMAT_NOT_ALLOWED",
        `${spec.title} requires ${spec.formatLabel}.`,
      );
    }
    const suppliedMime = normalizeArtworkMimeType(supplied.type);
    if (suppliedMime && suppliedMime !== inspected.mimeType) {
      throw new BrandStudioInputError(
        "ARTWORK_MIME_MISMATCH",
        "The file type does not match its uploaded bytes.",
      );
    }
    if (!artworkFilenameMatches(supplied.name, inspected)) {
      throw new BrandStudioInputError(
        "ARTWORK_EXTENSION_MISMATCH",
        "The filename extension does not match the image bytes.",
      );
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
      throw new BrandStudioInputError(
        "ARTWORK_ALT_TEXT_TOO_LONG",
        "Artwork alternative text must be 240 characters or fewer.",
      );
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
    const current = await readArtworkBySlot(
      db,
      auth.principal.organizationId,
      auth.channel.id,
      slot,
    );
    const replayed = Boolean(
      current &&
      current.assetId === assetId &&
      current.altText === altText &&
      current.status === "pending_review" &&
      (expectedVersion === current.version || expectedVersion === current.version - 1),
    );
    if (!replayed && (current?.version ?? 0) !== expectedVersion) {
      throw new BrandStudioInputError(
        "ARTWORK_VERSION_CONFLICT",
        "This artwork changed. Refresh before replacing it.",
        409,
      );
    }

    const existingAsset = await db
      .prepare(
        `
        SELECT status, archive_provider AS archiveProvider,
               storage_key AS storageKey, mime_type AS mimeType,
               byte_size AS byteSize, sha256
        FROM media_assets
        WHERE id = ? AND organization_id = ?
        LIMIT 1
      `,
      )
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
      (existingAsset.status !== "ready" ||
        existingAsset.archiveProvider !== "r2_owned" ||
        existingAsset.storageKey !== storageKey ||
        existingAsset.mimeType !== inspected.mimeType ||
        Number(existingAsset.byteSize) !== bytes.byteLength ||
        existingAsset.sha256 !== sha256)
    ) {
      return apiError(
        "ARTWORK_ASSET_CONFLICT",
        "The private artwork asset could not be reconciled.",
        409,
      );
    }

    const bucket = getMediaBucket();
    try {
      await retainImage(bucket, {
        key: storageKey,
        bytes,
        byteSize: bytes.byteLength,
        sha256,
        mimeType: inspected.mimeType,
        metadata: {
          organization: auth.principal.organizationId,
          channel: auth.channel.id,
          slot,
          sha256,
          reviewStatus: "pending_review",
          visualPolicy: "no_baked_play_photo_or_verified_badge",
        },
      });
    } catch {
      return apiError(
        "ARTWORK_ARCHIVE_CONFLICT",
        "The private artwork archive could not be reconciled.",
        409,
      );
    }

    const authority = artworkMutationAuthority(
      auth.channel.id,
      auth.principal.actor,
      auth.channel.role,
      accountUserId,
    );
    const exactPending = `EXISTS(SELECT 1 FROM channel_artwork_assets caa JOIN media_assets ma
      ON ma.id=caa.asset_id AND ma.organization_id=caa.organization_id
      WHERE caa.organization_id='org_tngo' AND caa.channel_id=? AND caa.slot=? AND caa.asset_id=?
        AND caa.version=? AND caa.alt_text=? AND caa.status='pending_review'
        AND ma.status='ready' AND ma.archive_provider='r2_owned' AND ma.storage_key=?
        AND ma.sha256=? AND ma.byte_size=? AND ma.mime_type=?)`;
    const nextVersion = replayed ? current!.version : expectedVersion + 1;
    const pendingBinds = [
      auth.channel.id,
      slot,
      assetId,
      nextVersion,
      altText,
      storageKey,
      sha256,
      bytes.byteLength,
      inspected.mimeType,
    ];
    try {
      if (replayed) {
        // An exact pending retry is read-only, but must still match current authority and the same durable revision.
        await db.batch([
          db
            .prepare(
              `SELECT json(CASE WHEN ${exactPending} AND ${authority.clause}
          THEN '{}' ELSE 'artwork mutation conflict' END)`,
            )
            .bind(...pendingBinds, ...authority.binds),
        ]);
      } else {
        const now = new Date().toISOString();
        const artworkId = current?.id ?? `channel_artwork_${crypto.randomUUID()}`;
        const mutationToken = crypto.randomUUID(),
          action = "channel_artwork.submitted";
        const audit = await channelAuditStatement(db, {
          actor: auth.principal.actor,
          actorRole: auth.channel.role,
          channelId: auth.channel.id,
          action,
          entityType: "channel_artwork_asset",
          entityId: artworkId,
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
            mutationToken,
          },
          guard: { clause: `changes()=1 AND ${exactPending}`, binds: pendingBinds },
        });
        const write = current
          ? db
              .prepare(
                `UPDATE channel_artwork_assets SET asset_id=?,width=?,height=?,alt_text=?,submitted_by=?,
              status='pending_review',reviewed_by=NULL,reviewed_at=NULL,version=version+1,updated_at=?
              WHERE organization_id='org_tngo' AND id=? AND channel_id=? AND slot=? AND version=?
                AND ${authority.clause}`,
              )
              .bind(
                assetId,
                inspected.width,
                inspected.height,
                altText,
                auth.principal.actor,
                now,
                artworkId,
                auth.channel.id,
                slot,
                expectedVersion,
                ...authority.binds,
              )
          : db
              .prepare(
                `INSERT INTO channel_artwork_assets
              (id,organization_id,channel_id,slot,asset_id,width,height,alt_text,status,submitted_by,reviewed_by,reviewed_at,version,created_at,updated_at)
              SELECT ?,'org_tngo',?,?,?,?,?,?,'pending_review',?,NULL,NULL,1,?,?
              WHERE ${authority.clause} AND NOT EXISTS(SELECT 1 FROM channel_artwork_assets
                WHERE organization_id='org_tngo' AND channel_id=? AND slot=?)`,
              )
              .bind(
                artworkId,
                auth.channel.id,
                slot,
                assetId,
                inspected.width,
                inspected.height,
                altText,
                auth.principal.actor,
                now,
                now,
                ...authority.binds,
                auth.channel.id,
                slot,
              );
        await db.batch([
          db
            .prepare(
              `INSERT OR IGNORE INTO media_assets
            (id,organization_id,kind, status, archive_provider, storage_key,filename,mime_type,byte_size,sha256,created_by,created_at,updated_at)
            SELECT ?,'org_tngo','channel_artwork', 'ready', 'r2_owned',?,?,?,?,?,?,?,? WHERE ${authority.clause}`,
            )
            .bind(
              assetId,
              storageKey,
              filename,
              inspected.mimeType,
              bytes.byteLength,
              sha256,
              auth.principal.actor,
              now,
              now,
              ...authority.binds,
            ),
          write,
          audit,
          artworkMutationAssertion(db, {
            id: artworkId,
            channelId: auth.channel.id,
            slot,
            assetId,
            version: nextVersion,
            status: "pending_review",
            actor: auth.principal.actor,
            at: now,
            action,
            mutationToken,
            authority,
          }),
        ]);
      }
    } catch (reason) {
      if (
        reason instanceof Error &&
        /malformed JSON|artwork mutation conflict/i.test(reason.message)
      ) {
        throw new BrandStudioInputError(
          "ARTWORK_VERSION_CONFLICT",
          "Artwork or channel access changed. Refresh before replacing it.",
          409,
        );
      }
      throw reason;
    }

    const artwork = await readArtworkBySlot(
      db,
      auth.principal.organizationId,
      auth.channel.id,
      slot,
    );
    if (!artwork)
      return apiError("ARTWORK_SAVE_FAILED", "The private artwork record was not saved.", 500);
    return Response.json(
      { artwork: artworkResponse(artwork, auth.channel.slug), replayed },
      {
        status: current ? 200 : 201,
        headers: { "cache-control": "private, no-store" },
      },
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.artwork.post", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}

async function readArtworkBySlot(
  db: D1Database,
  organizationId: string,
  channelId: string,
  slot: ChannelArtworkSlot,
) {
  return db
    .prepare(
      `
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
    `,
    )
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
  return (
    value
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 120) || "channel"
  );
}

function formatMiB(bytes: number) {
  return `${Math.round(bytes / 1024 / 1024)} MiB`;
}
