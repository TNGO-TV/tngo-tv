import { logError } from "./log";
import { actorUserId } from "./request";
import { getD1 } from "../../db";
import {
  BrandStudioInputError,
  type BrandStudioChannel,
  type BrandStudioPrincipal,
  channelAuditStatement,
} from "./brand-studio";
import { requireOriginalReceipt, type OriginalReceipt } from "./media-originals";
import { signedOriginalSourceUrl } from "./media-source-signature";
import { sha256Hex } from "./crypto";
import { uploadStandardProblem } from "../domain/upload-standard";
import { studioMuxReady, type StudioMux } from "./studio-mux";
type Scope = { channel: BrandStudioChannel; principal: BrandStudioPrincipal };
type Row = {
  id: string;
  channel_id: string;
  media_id: string;
  asset_id: string;
  upload_id: string;
  original_id: string;
  actor: string;
  format: "film" | "story";
  request_sha256: string;
  provider_asset_id: string | null;
  status: string;
  error_code: string | null;
};
const fail = (code: string, message: string, status = 409): never => {
  throw new BrandStudioInputError(code, message, status);
};
export const studioMuxUploadView = (row: Row) => ({
  id: row.id,
  mediaId: row.media_id,
  assetId: row.asset_id,
  status: row.status,
  errorCode: row.error_code,
});
async function originalFor(row: Row) {
  const receipt = await getD1()
    .prepare(
      "SELECT * FROM media_original_receipts WHERE original_id=? AND organization_id='org_tngo'",
    )
    .bind(row.original_id)
    .first<OriginalReceipt>();
  if (!receipt) fail("ORIGINAL_REQUIRED", "Original unavailable.");
  return requireOriginalReceipt(
    row.original_id,
    { organizationId: "org_tngo", kind: "channel", id: row.channel_id, actor: row.actor },
    { byteSize: receipt!.byte_size, filename: receipt!.filename },
  );
}
async function acceptReady(row: Row, mux: StudioMux) {
  if (!row.provider_asset_id || row.status !== "processing") return row;
  const asset = await mux.asset(row.provider_asset_id);
  if (asset.id !== row.provider_asset_id) fail("MUX_IDENTITY_MISMATCH", "Upload unavailable.");
  if (asset.status === "errored") {
    await getD1()
      .prepare(
        "UPDATE studio_mux_uploads SET status='failed',error_code='MUX_PROCESSING_FAILED',updated_at=? WHERE id=? AND status='processing'",
      )
      .bind(new Date().toISOString(), row.id)
      .run();
    return { ...row, status: "failed", error_code: "MUX_PROCESSING_FAILED" };
  }
  let ready;
  try {
    ready = studioMuxReady(asset, row.original_id, row.asset_id, row.format);
  } catch (error) {
    if (!(error instanceof Error && error.name === "AbortError")) {
      const context = { requestId: crypto.randomUUID(), jobId: `processing_${row.asset_id}` };
      logError("studio.uploads.inspect", error, context);
    }

    await getD1()
      .prepare(
        "UPDATE studio_mux_uploads SET status='failed',error_code='MUX_STANDARD_REJECTED',updated_at=? WHERE id=? AND status='processing'",
      )
      .bind(new Date().toISOString(), row.id)
      .run();
    return { ...row, status: "failed", error_code: "MUX_STANDARD_REJECTED" };
  }
  if (!ready) return row;
  await originalFor(row);
  const db = getD1();
  const now = new Date().toISOString();
  await db.batch([
    db
      .prepare(
        "UPDATE media_assets SET status='ready',updated_at=? WHERE id=? AND organization_id='org_tngo' AND video_provider='mux' AND provider_asset_id=?",
      )
      .bind(now, row.asset_id, row.provider_asset_id),
    db
      .prepare(
        `INSERT INTO media_asset_mux_playback(asset_id,organization_id,mux_asset_id,playback_id,playback_policy,status,duration_ms,aspect_ratio,created_at,updated_at)
      VALUES(?,'org_tngo',?,?,'signed','ready',?,?,?,?) ON CONFLICT(asset_id) DO UPDATE SET mux_asset_id=excluded.mux_asset_id,playback_id=excluded.playback_id,status='ready',duration_ms=excluded.duration_ms,aspect_ratio=excluded.aspect_ratio,updated_at=excluded.updated_at`,
      )
      .bind(
        row.asset_id,
        ready.muxAssetId,
        ready.playbackId,
        ready.durationMs,
        `${ready.width}:${ready.height}`,
        now,
        now,
      ),
    db
      .prepare(
        `INSERT INTO media_asset_video_metadata(asset_id,organization_id,provider_asset_id,width,height,duration_ms,verified_at)
      VALUES(?,'org_tngo',?,?,?,?,?) ON CONFLICT(asset_id) DO UPDATE SET provider_asset_id=excluded.provider_asset_id,width=excluded.width,height=excluded.height,duration_ms=excluded.duration_ms,verified_at=excluded.verified_at`,
      )
      .bind(row.asset_id, row.provider_asset_id, ready.width, ready.height, ready.durationMs, now),
    db
      .prepare(
        "UPDATE official_channel_media SET width=?,height=?,duration_ms=?,orientation=?,updated_at=? WHERE id=? AND channel_id=? AND organization_id='org_tngo' AND archive_asset_id=?",
      )
      .bind(
        ready.width,
        ready.height,
        ready.durationMs,
        row.format === "story" ? "portrait" : "landscape",
        now,
        row.media_id,
        row.channel_id,
        row.asset_id,
      ),
    db
      .prepare(
        "UPDATE official_channel_media_playback SET playback_status='stream_ready',source_kind='mux',version=version+1,updated_at=? WHERE media_id=?",
      )
      .bind(now, row.media_id),
    db
      .prepare(
        "UPDATE media_processing_jobs SET status='ready',updated_at=? WHERE asset_id=? AND organization_id='org_tngo' AND provider='mux' AND job_type='adaptive_package'",
      )
      .bind(now, row.asset_id),
    db
      .prepare(
        "UPDATE studio_mux_uploads SET status='ready',error_code=NULL,updated_at=? WHERE id=? AND status='processing' AND provider_asset_id=?",
      )
      .bind(now, row.id, row.provider_asset_id),
  ]);
  return { ...row, status: "ready", error_code: null };
}
/**
 * Re-reads the Mux asset behind a processing upload when Mux reports it ready or errored. The
 * webhook is only a nudge: readiness is still decided from Mux's own asset record.
 */
export async function refreshStudioMuxUploadForAsset(muxAssetId: string, mux: StudioMux) {
  const row = await getD1()
    .prepare(
      "SELECT * FROM studio_mux_uploads WHERE organization_id='org_tngo' AND provider_asset_id=? AND status='processing' LIMIT 1",
    )
    .bind(muxAssetId)
    .first<Row>();
  return row ? studioMuxUploadView(await acceptReady(row, mux)) : null;
}
export async function listStudioMuxUploads(scope: Scope, mux: StudioMux) {
  const rows = await getD1()
    .prepare(
      `SELECT upload.* FROM studio_mux_uploads upload JOIN official_channel_media media ON media.id=upload.media_id AND media.organization_id=upload.organization_id AND media.channel_id=upload.channel_id
    WHERE upload.organization_id=? AND upload.channel_id=? AND media.inclusion_status<>'excluded' ORDER BY upload.created_at DESC LIMIT 20`,
    )
    .bind(scope.principal.organizationId, scope.channel.id)
    .all<Row>();
  const items = [];
  for (const row of rows.results) {
    try {
      items.push(studioMuxUploadView(await acceptReady(row, mux)));
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) {
        const context = { requestId: crypto.randomUUID(), jobId: `processing_${row.asset_id}` };
        logError("studio.uploads.refresh", error, context);
      }

      items.push(studioMuxUploadView(row));
    }
  }
  return items;
}
export async function startStudioMuxUpload(
  scope: Scope,
  request: Request,
  input: Record<string, unknown>,
  mux: StudioMux,
) {
  const format =
    input.format === "film" || input.format === "story"
      ? input.format
      : fail("UPLOAD_FORMAT_REQUIRED", "Choose Film or Story.", 400);
  const title = typeof input.title === "string" ? input.title.trim() : "",
    synopsis = typeof input.synopsis === "string" ? input.synopsis.trim() : "";
  if (!title || title.length > 160 || synopsis.length > 4000 || /[\x00-\x1f]/.test(title))
    fail("UPLOAD_TITLE_INVALID", "Enter a title.", 400);
  const problem = uploadStandardProblem(
    format,
    Number(input.width) || null,
    Number(input.height) || null,
    Number(input.durationSeconds) || null,
  );
  if (problem) fail("UPLOAD_STANDARD_REJECTED", problem, 400);
  const key = request.headers.get("idempotency-key") ?? "";
  if (!/^[A-Za-z0-9_.:-]{16,128}$/.test(key))
    fail("UPLOAD_KEY_REQUIRED", "Refresh this upload.", 400);
  const canDeclare = scope.channel.role === "owner" || scope.channel.role === "brand_admin";
  const rightsOwner = typeof input.rightsOwner === "string" ? input.rightsOwner.trim() : "";
  if (!rightsOwner || rightsOwner.length > 160)
    fail("RIGHTS_OWNER_REQUIRED", "Enter the rights owner.", 400);
  const music =
    canDeclare && ["none", "owned", "licensed"].includes(String(input.musicRightsStatus))
      ? String(input.musicRightsStatus)
      : "unconfirmed";
  const rights = canDeclare && input.rightsConfirmed === true,
    release = canDeclare && input.publicReleaseConfirmed === true;
  const hash = await sha256Hex(
    JSON.stringify({
      originalId: input.originalId,
      format,
      title,
      synopsis,
      rightsOwner,
      music,
      rights,
      release,
    }),
  );
  const db = getD1();
  const prior = await db
    .prepare(
      "SELECT * FROM studio_mux_uploads WHERE organization_id=? AND channel_id=? AND actor=? AND request_key=?",
    )
    .bind(scope.principal.organizationId, scope.channel.id, scope.principal.actor, key)
    .first<Row>();
  if (prior) {
    if (prior.request_sha256 !== hash) fail("UPLOAD_CHANGED", "This upload changed. Refresh.");
    if (prior.status === "uncertain" && prior.error_code === "MUX_REFUSED" && !prior.provider_asset_id)
      return retryUnconfirmedIngest(scope, request, input, prior, mux);
    return studioMuxUploadView(await acceptReady(prior, mux));
  }
  const original = await requireOriginalReceipt(
    input.originalId,
    {
      organizationId: scope.principal.organizationId,
      kind: "channel",
      id: scope.channel.id,
      actor: scope.principal.actor,
    },
    {
      byteSize: Number(input.byteSize),
      filename: typeof input.filename === "string" ? input.filename : "",
    },
  );
  const ids = {
    id: `mux_upload_${crypto.randomUUID()}`,
    asset: `asset_${crypto.randomUUID()}`,
    media: `media_${crypto.randomUUID()}`,
    upload: `upload_${crypto.randomUUID()}`,
    delivery: `delivery_${crypto.randomUUID()}`,
  };
  const source = await signedOriginalSourceUrl(original.original_id, new URL(request.url).origin);
  const now = new Date().toISOString();
  const workspace = await db
    .prepare(
      "SELECT terms_version FROM channel_studio_workspaces WHERE channel_id=? AND organization_id=? AND status='active'",
    )
    .bind(scope.channel.id, scope.principal.organizationId)
    .first<{ terms_version: string }>();
  if (!workspace) fail("WORKSPACE_UNAVAILABLE", "Workspace unavailable.", 403);
  const originalUpload = await db
    .prepare(
      "SELECT client_fingerprint_sha256 FROM media_original_uploads WHERE id=? AND status='verified'",
    )
    .bind(original.original_id)
    .first<{ client_fingerprint_sha256: string }>();
  if (!originalUpload) fail("ORIGINAL_REQUIRED", "Original unavailable.");
  const authority =
    scope.channel.role === "owner"
      ? "EXISTS(SELECT 1 FROM organization_memberships WHERE organization_id='org_tngo' AND user_email=? AND status='active' AND role IN ('owner','platform_owner'))"
      : "EXISTS(SELECT 1 FROM channel_memberships WHERE organization_id='org_tngo' AND channel_id=? AND user_email=? AND account_user_id=? AND status='active' AND role=?)";
  const authorityValues =
    scope.channel.role === "owner"
      ? [scope.principal.actor]
      : [scope.channel.id, scope.principal.actor, actorUserId(), scope.channel.role];
  const pending = await db
    .prepare(
      "SELECT count(*) AS count FROM studio_mux_uploads WHERE organization_id=? AND actor=? AND status IN ('reserved','processing','uncertain')",
    )
    .bind(scope.principal.organizationId, scope.principal.actor)
    .first<{ count: number }>();
  if ((pending?.count ?? 0) >= 5) fail("UPLOAD_LIMIT", "Wait for an upload to finish.", 429);
  const declaration = JSON.stringify({
    originalId: original.original_id,
    format,
    rightsOwner,
    musicRightsStatus: music,
    rightsConfirmed: rights,
    publicReleaseConfirmed: release,
  });
  await db.batch([
    db
      .prepare(
        `INSERT INTO media_assets(id,organization_id,kind,status,archive_provider,video_provider,stream_access_policy,storage_key,filename,mime_type,byte_size,created_by,created_at,updated_at)
      SELECT ?,'org_tngo','video_master','processing','r2_owned','mux','signed_required',?,?,?,?,?,?,? WHERE ${authority} AND EXISTS(SELECT 1 FROM channel_studio_workspaces WHERE channel_id=? AND organization_id='org_tngo' AND status='active') AND (SELECT count(*) FROM studio_mux_uploads WHERE organization_id='org_tngo' AND actor=? AND status IN ('reserved','processing','uncertain'))<5`,
      )
      .bind(
        ids.asset,
        original.storage_key,
        original.filename,
        original.mime_type,
        original.byte_size,
        scope.principal.actor,
        now,
        now,
        ...authorityValues,
        scope.channel.id,
        scope.principal.actor,
      ),
    db
      .prepare(
        `INSERT INTO official_channel_media(id,organization_id,channel_id,title,description,media_kind,mime_type,source_provider,source_file_id,source_path,inclusion_status,release_status,automatic_publish,automatic_syndication,created_at,updated_at)
      VALUES(?,'org_tngo',?,?,?,'video',?,'tngo_portal',?,?,'included_private','draft_only',0,0,?,?)`,
      )
      .bind(
        ids.media,
        scope.channel.id,
        title,
        synopsis,
        original.mime_type,
        original.original_id,
        `tngo://private-ingest/${ids.id}`,
        now,
        now,
      ),
    db
      .prepare(
        `INSERT INTO media_uploads(id,organization_id,channel_id,target_media_id,asset_id,initiated_by,provider_upload_id,status,storage_key,filename,mime_type,byte_size,rights_owner,rights_confirmed,music_rights_status,public_release_confirmed,archive_verification_status,archive_verified_at,archive_etag,integrity_manifest_sha256,idempotency_key,initiation_request_sha256,manufacturer_name,title,content_category,client_fingerprint_sha256,part_size,total_parts,expires_at,created_at,updated_at)
      VALUES(?,'org_tngo',?,?,?,?,?,'archive_validated',?,?,?,?,?,?,?,?,'verified',?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .bind(
        ids.upload,
        scope.channel.id,
        ids.media,
        ids.asset,
        scope.principal.actor,
        `mux-source:${ids.asset}`,
        original.storage_key,
        original.filename,
        original.mime_type,
        original.byte_size,
        rightsOwner,
        rights ? 1 : 0,
        music,
        release ? 1 : 0,
        original.verified_at,
        original.object_etag,
        original.checksum,
        `mux:${key}`,
        hash,
        scope.channel.name,
        title,
        "behind_the_scenes",
        originalUpload!.client_fingerprint_sha256,
        8388608,
        Math.ceil(original.byte_size / 8388608),
        new Date(Date.now() + 86400000).toISOString(),
        now,
        now,
      ),
    db
      .prepare(
        "UPDATE official_channel_media SET archive_asset_id=? WHERE id=? AND channel_id=? AND organization_id='org_tngo'",
      )
      .bind(ids.asset, ids.media, scope.channel.id),
    db
      .prepare(
        `INSERT INTO official_channel_media_playback(media_id,playback_status,source_kind,created_at,updated_at) VALUES(?,'processing','mux',?,?)`,
      )
      .bind(ids.media, now, now),
    db
      .prepare(
        `INSERT INTO media_processing_jobs(id,organization_id,asset_id,job_type,provider,status,input_storage_key,output_prefix,profile_json,requested_by,created_at,updated_at) VALUES(?,'org_tngo',?,'adaptive_package','mux','processing',?,?,'{}',?,?,?)`,
      )
      .bind(
        `processing_${ids.asset}`,
        ids.asset,
        original.storage_key,
        `mux/${ids.asset}`,
        scope.principal.actor,
        now,
        now,
      ),
    db
      .prepare(
        `INSERT INTO media_original_deliveries(id,original_id,organization_id,asset_id,provider,status,created_at,updated_at) VALUES(?,?,'org_tngo',?,'mux','submitting',?,?)`,
      )
      .bind(ids.delivery, original.original_id, ids.asset, now, now),
    db
      .prepare(
        `INSERT INTO media_rights_declarations(id,organization_id,upload_id,declaration_version,terms_version,declarant_email,declaration_json,declaration_sha256,created_at) VALUES(?,'org_tngo',?,1,?,?,?,?,?)`,
      )
      .bind(
        `rights_${crypto.randomUUID()}`,
        ids.upload,
        workspace!.terms_version,
        scope.principal.actor,
        declaration,
        await sha256Hex(declaration),
        now,
      ),
    db
      .prepare(
        `INSERT INTO studio_mux_uploads(id,channel_id,media_id,asset_id,upload_id,original_id,actor,format,request_key,request_sha256,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,'reserved',?,?)`,
      )
      .bind(
        ids.id,
        scope.channel.id,
        ids.media,
        ids.asset,
        ids.upload,
        original.original_id,
        scope.principal.actor,
        format,
        key,
        hash,
        now,
        now,
      ),
    await channelAuditStatement(db, {
      actor: scope.principal.actor,
      actorRole: scope.channel.role,
      channelId: scope.channel.id,
      request,
      action: "media.mux_upload_reserved",
      entityType: "official_channel_media",
      entityId: ids.media,
      payload: { originalId: original.original_id, assetId: ids.asset, automaticPublish: false },
    }),
  ]);
  return ingestReservation(scope, request, mux, ids, original, source);
}

/**
 * Hands a reserved upload to Mux. Any failure leaves the row 'uncertain' with no provider asset;
 * a refused one is handed over again by the same request key (see retryUnconfirmedIngest).
 */
async function ingestReservation(
  scope: Scope,
  request: Request,
  mux: StudioMux,
  ids: { id: string; asset: string; delivery: string },
  original: OriginalReceipt,
  source: URL | string,
) {
  const db = getD1();
  const now = new Date().toISOString();
  try {
    const provider = await mux.ingest(
      {
        originalId: original.original_id,
        organizationId: original.organization_id,
        byteSize: original.byte_size,
        checksumAlgorithm: original.checksum_algorithm,
        checksum: original.checksum,
      },
      ids.asset,
      source.toString(),
    );
    if (
      provider.passthrough !==
      JSON.stringify({ assetId: ids.asset, originalId: original.original_id })
    )
      throw Error("MUX_IDENTITY_MISMATCH");
    await originalFor({
      original_id: original.original_id,
      channel_id: scope.channel.id,
      actor: scope.principal.actor,
    } as Row);
    await db.batch([
      db
        .prepare(
          "UPDATE media_assets SET provider_asset_id=?,updated_at=? WHERE id=? AND organization_id='org_tngo' AND video_provider='mux'",
        )
        .bind(provider.id, now, ids.asset),
      db
        .prepare(
          "UPDATE media_original_deliveries SET provider_asset_id=?,status='accepted',updated_at=? WHERE id=? AND organization_id='org_tngo' AND status='submitting'",
        )
        .bind(provider.id, now, ids.delivery),
      db
        .prepare(
          "UPDATE studio_mux_uploads SET provider_asset_id=?,status='processing',updated_at=? WHERE id=? AND status='reserved'",
        )
        .bind(provider.id, now, ids.id),
    ]);
    const row = await db
      .prepare("SELECT * FROM studio_mux_uploads WHERE id=?")
      .bind(ids.id)
      .first<Row>();
    if (!row) throw Error("MUX_RECEIPT_MISSING");
    return studioMuxUploadView(await acceptReady(row, mux));
  } catch (error) {
    if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError")) {
      const context = { request, jobId: `processing_${ids.asset}` };
      logError("studio.uploads.ingest", error, context);
    }

    await db.batch([
      db
        .prepare(
          "UPDATE studio_mux_uploads SET status='uncertain',error_code=?,updated_at=? WHERE id=? AND status='reserved'",
        )
        .bind(
          // Only a refusal Mux answered is known to have created nothing; anything else stays for inspection.
          error instanceof Error && error.message === "MUX_REFUSED" ? "MUX_REFUSED" : "MUX_INGEST_UNCONFIRMED",
          new Date().toISOString(),
          ids.id,
        ),
      db
        .prepare(
          "UPDATE media_original_deliveries SET status='unconfirmed',updated_at=? WHERE id=? AND status='submitting'",
        )
        .bind(new Date().toISOString(), ids.delivery),
    ]);
    fail("MUX_INGEST_UNCONFIRMED", "Your original is retained. Upload needs inspection.", 503);
  }
}

/**
 * A handoff that Mux refused outright (4xx, nothing created) is tried again under the same ids,
 * so the reservation (media, asset, rights declaration) is reused instead of piling up new rows.
 * Timeouts and 5xx stay 'uncertain': Mux may have created an asset.
 */
async function retryUnconfirmedIngest(
  scope: Scope,
  request: Request,
  input: Record<string, unknown>,
  prior: Row,
  mux: StudioMux,
) {
  const original = await requireOriginalReceipt(
    prior.original_id,
    {
      organizationId: scope.principal.organizationId,
      kind: "channel",
      id: scope.channel.id,
      actor: scope.principal.actor,
    },
    {
      byteSize: Number(input.byteSize),
      filename: typeof input.filename === "string" ? input.filename : "",
    },
  );
  const db = getD1();
  const delivery = await db
    .prepare(
      "SELECT id FROM media_original_deliveries WHERE asset_id=? AND organization_id='org_tngo' AND provider='mux' AND status='unconfirmed' AND provider_asset_id IS NULL ORDER BY created_at DESC LIMIT 1",
    )
    .bind(prior.asset_id)
    .first<{ id: string }>();
  if (!delivery) fail("UPLOAD_NEEDS_INSPECTION", "Upload needs inspection.");
  const now = new Date().toISOString();
  const [claimed] = await db.batch([
    db
      .prepare(
        "UPDATE studio_mux_uploads SET status='reserved',error_code=NULL,updated_at=? WHERE id=? AND status='uncertain' AND provider_asset_id IS NULL",
      )
      .bind(now, prior.id),
    db
      .prepare(
        "UPDATE media_original_deliveries SET status='submitting',updated_at=? WHERE id=? AND status='unconfirmed' AND provider_asset_id IS NULL",
      )
      .bind(now, delivery!.id),
  ]);
  // D1 counts trigger writes in meta.changes, so "at least one" is the claim test.
  if (Number(claimed.meta.changes ?? 0) < 1)
    fail("UPLOAD_BUSY", "This upload is already being sent. Refresh in a minute.");
  const source = await signedOriginalSourceUrl(original.original_id, new URL(request.url).origin);
  return ingestReservation(
    scope,
    request,
    mux,
    { id: prior.id, asset: prior.asset_id, delivery: delivery!.id },
    original,
    source,
  );
}
