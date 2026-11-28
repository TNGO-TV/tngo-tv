import { logError } from "./log";
import { requireOriginalReceipt } from "./media-originals";
import { submitOriginalToStream } from "./video-provider-adapters";
import { findScreening, recoverAcademyScreenings } from "./academy-moderation";
import { consumeAcademyLimit } from "./academy-upload-limits";
import { getD1 } from "../../db";
import { MEDIA_UPLOAD_MAX_BYTES, isAcceptedVideo, safeFilename } from "../domain/media-intake";
import { sha256Hex } from "./crypto";
import {
  assertStreamProviderConfigured,
  findExistingStreamVideo,
  getStreamVideo,
  createStreamPlaybackToken,
  streamSignedHlsUrl,
} from "./cloudflare-stream";
import { AcademyStudioInputError } from "./academy-studio";

export type AcademyMedia = {
  id: string;
  course_id: string;
  lesson_id: string | null;
  purpose: "trailer" | "lesson";
  asset_id: string;
  account_user_id: string;
  created_by: string;
  request_sha256: string;
  filename: string;
  byte_size: number;
  mime_type: string;
  rights_owner: string;
  music_rights: string;
  provider_asset_id: string | null;
  upload_url: string | null;
  expires_at: string;
  status: string;
  version: number;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
};
function fail(code: string, message: string, status = 409): never {
  throw new AcademyStudioInputError(code, message, status);
}
export function academyMediaView(row: AcademyMedia, includeUploadUrl = false) {
  return {
    id: row.id,
    purpose: row.purpose,
    lessonId: row.lesson_id,
    filename: row.filename,
    byteSize: row.byte_size,
    status: row.status,
    version: row.version,
    expiresAt: row.expires_at,
    reviewNotes: row.review_notes,
    rightsOwner: row.rights_owner,
    musicRights: row.music_rights,
    ...(includeUploadUrl && row.status === "uploading" && row.expires_at > new Date().toISOString()
      ? { uploadUrl: row.upload_url }
      : {}),
  };
}
export async function findAcademyMedia(courseId: string, uploadId: string) {
  return getD1()
    .prepare(
      "SELECT * FROM academy_media_uploads WHERE organization_id='org_tngo' AND course_id=? AND id=? LIMIT 1",
    )
    .bind(courseId, uploadId)
    .first<AcademyMedia>();
}
async function confirmRetainedAcademyConnection(
  row: AcademyMedia,
  uid: string,
  courseVersion: number,
) {
  const db = getD1(),
    at = new Date().toISOString();
  await db.batch([
    db
      .prepare(
        `UPDATE academy_media_uploads SET provider_asset_id=?,upload_url=NULL,status='uploading',updated_at=?,version=version+1
      WHERE id=? AND course_id=? AND account_user_id=? AND version=? AND status='provisioning' AND provider_asset_id IS NULL
      AND EXISTS(SELECT 1 FROM academy_courses c WHERE c.programme_id=course_id AND c.organization_id='org_tngo' AND c.status='draft' AND c.version=?)`,
      )
      .bind(uid, at, row.id, row.course_id, row.account_user_id, row.version, courseVersion),
    db
      .prepare(
        `UPDATE media_assets SET provider_asset_id=?,status='uploading',updated_at=? WHERE id=? AND organization_id='org_tngo'
      AND EXISTS(SELECT 1 FROM academy_media_uploads u WHERE u.id=? AND u.asset_id=media_assets.id AND u.version=? AND u.provider_asset_id=? AND u.status='uploading')`,
      )
      .bind(uid, at, row.asset_id, row.id, row.version + 1, uid),
    db
      .prepare(
        `SELECT CASE WHEN EXISTS(SELECT 1 FROM academy_media_uploads u JOIN media_assets a ON a.id=u.asset_id AND a.organization_id=u.organization_id
      WHERE u.id=? AND u.version=? AND u.status='uploading' AND u.provider_asset_id=? AND a.provider_asset_id=?)
      THEN 1 ELSE json_extract('changed Academy retained connection','$') END`,
      )
      .bind(row.id, row.version + 1, uid, uid),
  ]);
}
export async function startAcademyMedia(
  courseId: string,
  actor: string,
  accountUserId: string,
  courseVersion: number,
  input: Record<string, unknown>,
  sourceOrigin = "",
) {
  const purpose = input.purpose;
  const lessonId =
    purpose === "lesson" && typeof input.lessonId === "string" ? input.lessonId : null;
  const filename = safeFilename(typeof input.filename === "string" ? input.filename : "");
  const mimeType = typeof input.mimeType === "string" ? input.mimeType : "";
  const bytes = Number(input.byteSize);
  const key = typeof input.idempotencyKey === "string" ? input.idempotencyKey : "";
  const rightsOwner = typeof input.rightsOwner === "string" ? input.rightsOwner.trim() : "";
  if (
    !accountUserId ||
    !["trailer", "lesson"].includes(String(purpose)) ||
    (purpose === "lesson" && !lessonId) ||
    !/^[A-Za-z0-9_-]{16,100}$/.test(key) ||
    !filename ||
    !isAcceptedVideo(filename, mimeType) ||
    !Number.isSafeInteger(bytes) ||
    bytes < 1 ||
    bytes > MEDIA_UPLOAD_MAX_BYTES ||
    rightsOwner.length < 2 ||
    rightsOwner.length > 200 ||
    input.rightsConfirmed !== true ||
    !["none", "owned", "licensed"].includes(String(input.musicRights))
  ) {
    fail(
      "ACADEMY_MEDIA_INPUT_INVALID",
      "Choose a video destination, valid file and confirmed video/music rights.",
      400,
    );
  }
  const hash = await sha256Hex(
    JSON.stringify({
      originalId: input.originalId,
      courseId,
      lessonId,
      purpose,
      filename,
      mimeType,
      bytes,
      rightsOwner,
      musicRights: input.musicRights,
    }),
  );
  const db = getD1();
  const prior = await db
    .prepare(
      "SELECT * FROM academy_media_uploads WHERE organization_id='org_tngo' AND account_user_id=? AND idempotency_key=? LIMIT 1",
    )
    .bind(accountUserId, key)
    .first<AcademyMedia>();
  if (prior) {
    if (prior.request_sha256 !== hash)
      fail(
        "ACADEMY_MEDIA_REQUEST_CONFLICT",
        "This upload request belongs to different file details.",
      );
    const retained = await db
      .prepare(
        "SELECT original_id,status FROM media_original_deliveries WHERE asset_id=? AND organization_id='org_tngo' AND provider='cloudflare_stream'",
      )
      .bind(prior.asset_id)
      .first<{ original_id: string; status: string }>();
    if (retained && prior.status === "provisioning" && !prior.provider_asset_id) {
      const recovered = await submitOriginalToStream({
        originalId: retained.original_id,
        scope: { organizationId: "org_tngo", kind: "course", id: courseId, actor },
        assetId: prior.asset_id,
        filename,
        byteSize: bytes,
        sourceOrigin,
      });
      await confirmRetainedAcademyConnection(prior, recovered.uid, courseVersion);
      const saved = await findAcademyMedia(courseId, prior.id);
      if (!saved)
        fail("ACADEMY_MEDIA_UNAVAILABLE", "The recovered reservation could not be read.", 503);
      return { ...academyMediaView(saved, true), processingFromOriginal: true };
    }
    return {
      ...academyMediaView(prior, true),
      ...(retained?.status === "accepted" ? { processingFromOriginal: true } : {}),
    };
  }
  if (
    lessonId &&
    !(await db
      .prepare(
        "SELECT 1 FROM academy_lessons WHERE organization_id='org_tngo' AND course_id=? AND episode_id=? AND lesson_type='video' AND status IN ('draft','ready')",
      )
      .bind(courseId, lessonId)
      .first())
  )
    fail("ACADEMY_MEDIA_LESSON_INVALID", "Choose a video lesson in this draft course.", 404);
  try {
    assertStreamProviderConfigured();
  } catch {
    fail(
      "ACADEMY_STREAM_NOT_CONFIGURED",
      "The Stream upload connection is not configured for this environment.",
      503,
    );
  }
  const original = await requireOriginalReceipt(
    input.originalId,
    { organizationId: "org_tngo", kind: "course", id: courseId, actor },
    {
      filename,
      byteSize: bytes,
      fingerprint:
        typeof input.clientFingerprintSha256 === "string"
          ? input.clientFingerprintSha256
          : undefined,
    },
  );
  const id = `academy_upload_${crypto.randomUUID()}`;
  const asset = `asset_${await sha256Hex(JSON.stringify({ organizationId: "org_tngo", accountUserId, key }))}`;
  const now = new Date().toISOString();
  const expiry = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString();
  try {
    await db.batch([
      db
        .prepare(
          "INSERT INTO media_assets (id,organization_id,kind,status,archive_provider,video_provider,stream_access_policy,filename,mime_type,byte_size,created_by,created_at,updated_at) VALUES (?,'org_tngo','video','initiated','cloudflare_stream','cloudflare_stream','unverified',?,?,?,?,?,?)",
        )
        .bind(asset, filename, mimeType, bytes, actor, now, now),
      db
        .prepare(
          `INSERT INTO academy_media_uploads (id,organization_id,course_id,lesson_id,purpose,asset_id,account_user_id,created_by,idempotency_key,request_sha256,filename,byte_size,mime_type,rights_owner,music_rights,expires_at,created_at,updated_at)
      VALUES (?,'org_tngo',(SELECT programme_id FROM academy_courses WHERE programme_id=? AND organization_id='org_tngo' AND status='draft' AND version=?),?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .bind(
          id,
          courseId,
          courseVersion,
          lessonId,
          purpose,
          asset,
          accountUserId,
          actor,
          key,
          hash,
          filename,
          bytes,
          mimeType,
          rightsOwner,
          input.musicRights,
          expiry,
          now,
          now,
        ),
    ]);
  } catch (reason) {
    if (String(reason).includes("ACADEMY_UPLOAD_RESERVATION_LIMIT"))
      fail(
        "ACADEMY_UPLOAD_RESERVATION_LIMIT",
        "Upload limit reached: at most 5 active transfers, 20 videos per account per day and 5 files per destination per day.",
        429,
      );
    throw reason;
  }
  // Reservation precedes the provider call. An ambiguous provider failure leaves
  // provisioning for owner investigation; never retry creation automatically.
  let direct;
  try {
    direct = await submitOriginalToStream({
      originalId: original.original_id,
      scope: { organizationId: "org_tngo", kind: "course", id: courseId, actor },
      assetId: asset,
      filename,
      byteSize: bytes,
      sourceOrigin,
    });
  } catch (reason) {
    const rawCode = reason instanceof Error ? reason.message : "";
    const providerCode =
      /^STREAM_DIRECT_(?:INVALID_(?:ASSET|LOCATION|LENGTH|DURATION|EXPIRY)|REQUEST_FAILED|[0-9]+)$/.test(
        rawCode,
      )
        ? rawCode
        : "STREAM_DIRECT_REQUEST_FAILED";
    await db
      .prepare(
        "INSERT INTO audit_events (id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json) VALUES (?,'org_tngo',?,'academy.upload_connection_failed','academy_media_upload',?,?,?)",
      )
      .bind(
        crypto.randomUUID(),
        actor,
        id,
        crypto.randomUUID(),
        JSON.stringify({ assetId: asset, mediaVersion: 1, providerCode }),
      )
      .run();
    fail(
      "ACADEMY_STREAM_RESERVATION_UNCONFIRMED",
      `The video provider did not confirm an upload address (${providerCode}). Your reservation is saved; check its connection before starting another transfer.`,
      503,
    );
  }
  const pending = await findAcademyMedia(courseId, id);
  if (!pending) fail("ACADEMY_MEDIA_UNAVAILABLE", "The upload reservation could not be read.", 503);
  await confirmRetainedAcademyConnection(pending, direct.uid, courseVersion);
  const row = await findAcademyMedia(courseId, id);
  if (!row) fail("ACADEMY_MEDIA_UNAVAILABLE", "The upload could not be read.", 503);
  return { ...academyMediaView(row, true), processingFromOriginal: true };
}

/** Owner-only caller: inspect an unresolved reservation without creating or changing media. */
export async function inspectAcademyReservation(row: AcademyMedia) {
  if (row.provider_asset_id || !["provisioning", "failed"].includes(row.status))
    fail(
      "ACADEMY_RESERVATION_INSPECTION_INVALID",
      "Use Check processing for a video with a confirmed upload connection.",
    );
  const diagnostic = await getD1()
    .prepare(
      "SELECT payload_json FROM audit_events WHERE organization_id='org_tngo' AND entity_type='academy_media_upload' AND entity_id=? AND action='academy.upload_connection_failed' ORDER BY created_at DESC,id DESC LIMIT 1",
    )
    .bind(row.id)
    .first<{ payload_json: string }>();
  let recordedFailure: string | null = null;
  try {
    const saved = JSON.parse(diagnostic?.payload_json ?? "{}");
    if (
      saved.assetId === row.asset_id &&
      /^STREAM_DIRECT_(?:INVALID_(?:ASSET|LOCATION|LENGTH|DURATION|EXPIRY)|REQUEST_FAILED|[0-9]+)$/.test(
        saved.providerCode,
      )
    )
      recordedFailure = saved.providerCode;
  } catch {
    /* Never reflect malformed audit payloads. */
  }
  const reference = {
    uploadId: row.id,
    assetId: row.asset_id,
    mediaVersion: row.version,
    checkedAt: new Date().toISOString(),
    recordedFailure,
  };
  try {
    const video = await findExistingStreamVideo(row.asset_id);
    if (!video)
      return {
        ...reference,
        state: "not_found",
        providerReference: null,
        message:
          "No matching video was returned by the provider. This does not authorize another upload; confirm the original request in the Stream account first.",
      };
    const privateMatch =
      video.meta?.tngoAssetId === row.asset_id && video.requireSignedURLs === true;
    const providerState = [
      "pendingupload",
      "downloading",
      "queued",
      "inprogress",
      "ready",
      "error",
    ].includes(video.status?.state ?? "")
      ? video.status!.state
      : "unknown";
    return {
      ...reference,
      providerState,
      readyToStream: video.readyToStream === true,
      uploadExpiry:
        typeof video.uploadExpiry === "string" && Number.isFinite(Date.parse(video.uploadExpiry))
          ? video.uploadExpiry
          : null,
      recoverable:
        privateMatch &&
        video.readyToStream === true &&
        providerState === "ready" &&
        video.allowedOrigins?.includes("tngo.tv") === true,
      state: privateMatch ? "found" : "needs_review",
      providerReference: video.uid,
      message: privateMatch
        ? "The provider has a matching private video. The upload connection still needs owner recovery; no new upload was created."
        : "The provider record needs identity or privacy review. Do not attach or publish it.",
    };
  } catch (reason) {
    if (!(
      reason instanceof Error &&
      (reason.name === "AbortError" || reason.name === "SyntaxError")
    )) {
      const context = { requestId: crypto.randomUUID(), jobId: row.id };
      logError("academy.media.inspect", reason, context);
    }

    const message = reason instanceof Error ? reason.message : "";
    const code = /^STREAM_(?:LIST_(?:[0-9]+|REQUEST_FAILED)|PROVIDER_NOT_CONFIGURED)$/.test(message)
      ? message
      : "STREAM_INSPECTION_FAILED";
    return {
      ...reference,
      state: "unavailable",
      providerReference: null,
      code,
      message:
        "The provider could not be inspected. Check the configured Stream account and token access before trying another upload.",
    };
  }
}

export async function reconcileAcademyReservation(row: AcademyMedia, expectedVersion: number) {
  if (
    row.provider_asset_id ||
    !["provisioning", "failed"].includes(row.status) ||
    row.version !== expectedVersion
  )
    fail("ACADEMY_RESERVATION_CHANGED", "Refresh this reservation before recovery.");
  const linked = await getD1()
    .prepare(
      "SELECT original_id FROM media_original_deliveries WHERE asset_id=? AND organization_id='org_tngo' AND provider='cloudflare_stream'",
    )
    .bind(row.asset_id)
    .first<{ original_id: string }>();
  let video;
  if (linked) {
    const recovered = await submitOriginalToStream({
      originalId: linked.original_id,
      scope: {
        organizationId: "org_tngo",
        kind: "course",
        id: row.course_id,
        actor: row.created_by,
      },
      assetId: row.asset_id,
      filename: row.filename,
      byteSize: row.byte_size,
      sourceOrigin: "https://tngo.tv",
    });
    video = await getStreamVideo(recovered.uid);
  } else {
    // Existing pre-retention reservations remain readable/recoverable and are
    // explicitly listed as historical original-custody gaps by the inventory.
    video = await findExistingStreamVideo(row.asset_id);
  }
  if (
    !video ||
    video.meta?.tngoAssetId !== row.asset_id ||
    video.requireSignedURLs !== true ||
    !video.allowedOrigins?.includes("tngo.tv")
  )
    fail(
      "ACADEMY_RECOVERY_IDENTITY",
      "Recovery requires the matching private provider video and TNGO playback restriction.",
    );
  if (!video.readyToStream || video.status?.state !== "ready")
    fail(
      "ACADEMY_RECOVERY_NOT_PROCESSED",
      "The original provider video has not finished uploading and processing. Its expired upload address cannot be recreated from the video ID. No replacement was created.",
    );
  const db = getD1();
  const now = new Date().toISOString();
  const results = await db.batch([
    db
      .prepare(
        `UPDATE academy_media_uploads SET provider_asset_id=?,status='quarantined',upload_url=NULL,version=version+1,updated_at=?
      WHERE id=? AND organization_id='org_tngo' AND version=? AND provider_asset_id IS NULL AND status IN ('provisioning','failed')
      AND EXISTS (SELECT 1 FROM academy_courses c WHERE c.programme_id=course_id AND c.status='draft')`,
      )
      .bind(video.uid, now, row.id, expectedVersion),
    db
      .prepare(
        `UPDATE media_assets SET provider_asset_id=?,updated_at=? WHERE id=? AND organization_id='org_tngo'
      AND EXISTS (SELECT 1 FROM academy_media_uploads u WHERE u.id=? AND u.asset_id=media_assets.id AND u.version=? AND u.status='quarantined' AND u.provider_asset_id=?)`,
      )
      .bind(video.uid, now, row.asset_id, row.id, expectedVersion + 1, video.uid),
  ]);
  if (results.some((r) => Number(r.meta.changes) !== 1))
    fail("ACADEMY_RESERVATION_CHANGED", "This reservation changed. Refresh before continuing.");
  return {
    recovered: true,
    status: "quarantined",
    message:
      "Existing video recovered into quarantine. Technical checks and human review are still required.",
  };
}

export async function refreshAcademyMedia(row: AcademyMedia) {
  if (row.status !== "uploading" || !row.provider_asset_id) return academyMediaView(row);
  const video = await getStreamVideo(row.provider_asset_id);
  if (
    video.uid !== row.provider_asset_id ||
    video.meta?.tngoAssetId !== row.asset_id ||
    video.requireSignedURLs !== true
  )
    fail(
      "ACADEMY_MEDIA_PROVIDER_MISMATCH",
      "This video's identity or privacy settings require an owner review.",
    );
  if (video.status?.state === "error") {
    await getD1()
      .prepare(
        "UPDATE academy_media_uploads SET status='failed',upload_url=NULL,version=version+1,updated_at=? WHERE id=? AND status='uploading' AND version=?",
      )
      .bind(new Date().toISOString(), row.id, row.version)
      .run();
    return academyMediaView({ ...row, status: "failed", version: row.version + 1 });
  }
  if (!video.readyToStream || video.status?.state !== "ready") {
    await getD1()
      .prepare("UPDATE academy_media_uploads SET updated_at=? WHERE id=? AND status='uploading'")
      .bind(new Date().toISOString(), row.id)
      .run();
    return academyMediaView(row, true);
  }
  const now = new Date().toISOString();
  await getD1()
    .prepare(
      "UPDATE academy_media_uploads SET status='quarantined',upload_url=NULL,version=version+1,updated_at=? WHERE id=? AND status='uploading' AND version=?",
    )
    .bind(now, row.id, row.version)
    .run();
  const current = await findAcademyMedia(row.course_id, row.id);
  if (!current) fail("ACADEMY_MEDIA_UNAVAILABLE", "The upload could not be read.", 503);
  return academyMediaView(current);
}
export async function previewAcademyMedia(row: AcademyMedia) {
  if (!["quarantined", "approved"].includes(row.status) || !row.provider_asset_id)
    fail("ACADEMY_MEDIA_NOT_READY", "Wait for processing before opening the private preview.");
  const token = await createStreamPlaybackToken(row.provider_asset_id);
  return { manifestUrl: streamSignedHlsUrl(token) };
}
export async function reviewAcademyMedia(
  row: AcademyMedia,
  actor: string,
  decision: string,
  notes: string,
  expectedVersion: number,
  expectedScreeningRevision: number,
) {
  if (
    row.status !== "quarantined" ||
    row.version !== expectedVersion ||
    !["approve", "reject"].includes(decision) ||
    notes.trim().length < 10 ||
    notes.length > 2000
  )
    fail(
      "ACADEMY_MEDIA_REVIEW_INVALID",
      "Review the current quarantined video and record a decision with notes.",
    );
  const now = new Date().toISOString();
  const screening = await findScreening(row.id);
  if (
    !screening ||
    screening.revision !== expectedScreeningRevision ||
    screening.decision ||
    screening.media_version !== row.version ||
    screening.asset_id !== row.asset_id ||
    screening.provider_asset_id !== row.provider_asset_id ||
    (decision === "approve" && screening.status !== "manual_required")
  )
    fail(
      "ACADEMY_SCREENING_REVIEW_REQUIRED",
      "Refresh screening findings. Approval requires completed technical checks and an explicit manual content review.",
    );
  const result = await getD1().batch([
    getD1()
      .prepare(
        `UPDATE academy_media_screenings SET decision=?,decided_by=?,decision_notes=?,decided_at=?,lease_until=NULL,revision=revision+1,updated_at=?
      WHERE upload_id=? AND revision=? AND decision IS NULL AND media_version=?
      AND EXISTS (SELECT 1 FROM academy_media_uploads u WHERE u.id=upload_id AND u.status='quarantined' AND u.version=?)`,
      )
      .bind(
        decision,
        actor,
        notes.trim(),
        now,
        now,
        row.id,
        expectedScreeningRevision,
        row.version,
        row.version,
      ),
    getD1()
      .prepare(
        `UPDATE academy_media_uploads SET status=?,reviewed_by=?,reviewed_at=?,review_notes=?,version=version+1,updated_at=?
      WHERE id=? AND status='quarantined' AND version=? AND EXISTS (SELECT 1 FROM academy_media_screenings s WHERE s.upload_id=? AND s.revision=? AND s.decision=? AND s.decided_by=?)`,
      )
      .bind(
        decision === "approve" ? "approved" : "rejected",
        actor,
        now,
        notes.trim(),
        now,
        row.id,
        expectedVersion,
        row.id,
        expectedScreeningRevision + 1,
        decision,
        actor,
      ),
  ]);
  if (result.some((r) => Number(r.meta.changes) !== 1))
    fail("ACADEMY_MEDIA_VERSION_CONFLICT", "This review changed. Refresh before trying again.");
  return { reviewed: true };
}

export async function attachAcademyMedia(
  row: AcademyMedia,
  actor: string,
  expectedCourseVersion: number,
  expectedLessonVersion: number,
) {
  if (
    row.status !== "approved" ||
    !row.provider_asset_id ||
    !Number.isSafeInteger(expectedCourseVersion)
  )
    fail(
      "ACADEMY_MEDIA_NOT_APPROVED",
      "Only an approved video can be attached to the current draft.",
    );
  const video = await getStreamVideo(row.provider_asset_id);
  if (
    video.uid !== row.provider_asset_id ||
    video.meta?.tngoAssetId !== row.asset_id ||
    !video.readyToStream ||
    video.status?.state !== "ready" ||
    video.requireSignedURLs !== true
  )
    fail(
      "ACADEMY_MEDIA_PROVIDER_MISMATCH",
      "Verify this video's identity, processing and privacy settings before attachment.",
    );
  const db = getD1();
  const now = new Date().toISOString();
  const mutation = `academy_mutation_${crypto.randomUUID()}`;
  const lessonVersion = Number.isSafeInteger(expectedLessonVersion) ? expectedLessonVersion : 0;
  const statements = [
    db
      .prepare(
        `UPDATE academy_courses SET trailer_asset_id=CASE WHEN ?='trailer' THEN ? ELSE trailer_asset_id END,
      updated_by=?,updated_at=?,last_mutation_id=?,version=version+1
      WHERE organization_id='org_tngo' AND programme_id=? AND status='draft' AND version=?
        AND EXISTS (SELECT 1 FROM academy_media_uploads u WHERE u.id=? AND u.course_id=academy_courses.programme_id AND u.status='approved' AND u.version=? AND EXISTS (SELECT 1 FROM academy_media_screenings s WHERE s.upload_id=u.id AND s.asset_id=u.asset_id AND s.provider_asset_id=u.provider_asset_id AND s.media_version=u.version-1 AND s.decision='approve'))
        AND (? IS NULL OR EXISTS (SELECT 1 FROM academy_lessons l WHERE l.episode_id=? AND l.course_id=academy_courses.programme_id AND l.version=? AND l.lesson_type='video' AND l.status IN ('draft','ready')))`,
      )
      .bind(
        row.purpose,
        row.asset_id,
        actor,
        now,
        mutation,
        row.course_id,
        expectedCourseVersion,
        row.id,
        row.version,
        row.lesson_id,
        row.lesson_id,
        lessonVersion,
      ),
    db
      .prepare(
        `UPDATE media_assets SET status='ready',stream_access_policy='signed_required',updated_at=? WHERE id=? AND organization_id='org_tngo'
      AND provider_asset_id=? AND EXISTS (SELECT 1 FROM academy_courses WHERE programme_id=? AND last_mutation_id=?)`,
      )
      .bind(now, row.asset_id, row.provider_asset_id, row.course_id, mutation),
  ];
  if (row.lesson_id)
    statements.push(
      db
        .prepare(
          `UPDATE academy_lessons SET video_asset_id=?,status='ready',updated_by=?,updated_at=?,version=version+1 WHERE episode_id=? AND course_id=? AND version=?
      AND EXISTS (SELECT 1 FROM academy_courses WHERE programme_id=? AND last_mutation_id=?)`,
        )
        .bind(
          row.asset_id,
          actor,
          now,
          row.lesson_id,
          row.course_id,
          lessonVersion,
          row.course_id,
          mutation,
        ),
      db
        .prepare(
          `UPDATE episodes SET status='ready',updated_at=?,version=version+1 WHERE id=? AND programme_id=?
      AND EXISTS (SELECT 1 FROM academy_courses WHERE programme_id=? AND last_mutation_id=?)`,
        )
        .bind(now, row.lesson_id, row.course_id, row.course_id, mutation),
    );
  const results = await db.batch(statements);
  if (results.some((result) => Number(result.meta.changes) !== 1))
    fail(
      "ACADEMY_MEDIA_ATTACHMENT_CONFLICT",
      "The draft changed. Refresh before attaching this video.",
    );
  return { attached: true, courseVersion: expectedCourseVersion + 1 };
}

/** Bounded provider reads; the existing recovery caller owns machine auth. */
export async function recoverAcademyMedia() {
  try {
    await consumeAcademyLimit("recovery:academy", 1, 60);
  } catch (reason) {
    if (reason instanceof AcademyStudioInputError && reason.status === 429)
      return { checked: 0, quarantined: 0, errors: 0, moderation: null };
    throw reason;
  }
  await getD1()
    .prepare(
      "UPDATE academy_media_uploads SET status='failed',upload_url=NULL,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id IN (SELECT id FROM academy_media_uploads WHERE status IN ('provisioning','uploading') AND datetime(expires_at,'+1 day')<CURRENT_TIMESTAMP ORDER BY expires_at,id LIMIT 20)",
    )
    .run();
  const rows = await getD1()
    .prepare(
      "SELECT * FROM academy_media_uploads WHERE status='uploading' AND provider_asset_id IS NOT NULL ORDER BY updated_at,id LIMIT 3",
    )
    .all<AcademyMedia>();
  const results = await Promise.allSettled(
    rows.results.map(async (row) => {
      try {
        return await refreshAcademyMedia(row);
      } finally {
        await getD1()
          .prepare(
            "UPDATE academy_media_uploads SET updated_at=? WHERE id=? AND status='uploading'",
          )
          .bind(new Date().toISOString(), row.id)
          .run();
      }
    }),
  );
  return {
    checked: results.length,
    quarantined: results.filter(
      (item) => item.status === "fulfilled" && item.value.status === "quarantined",
    ).length,
    errors: results.filter((item) => item.status === "rejected").length,
    moderation: await recoverAcademyScreenings(),
  };
}
