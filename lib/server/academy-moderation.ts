import { logError } from "./log";
import { getD1 } from "../../db";
import { getStreamVideo } from "./cloudflare-stream";
import { AcademyStudioInputError } from "./academy-studio";
export type Screening = {
  upload_id: string;
  asset_id: string;
  provider_asset_id: string;
  media_version: number;
  status: string;
  provider: string;
  job_id: string;
  attempts: number;
  next_attempt_at: string;
  lease_until: string | null;
  findings_json: string;
  last_error: string | null;
  decision: string | null;
  decided_by: string | null;
  decision_notes: string | null;
  decided_at: string | null;
  revision: number;
};
export function screeningView(row: Screening) {
  return {
    status: row.status,
    provider: row.provider,
    jobId: row.job_id,
    providerReference: row.provider_asset_id,
    mediaVersion: row.media_version,
    revision: row.revision,
    attempts: row.attempts,
    maxAttempts: 3,
    nextAttemptAt: row.next_attempt_at,
    findings: JSON.parse(row.findings_json) as Array<{ code: string; detail: string }>,
    lastError: row.last_error,
    automaticContentScreening: "not_connected",
    decision: row.decision,
    decidedBy: row.decided_by,
    decisionNotes: row.decision_notes,
    decidedAt: row.decided_at,
  };
}
export async function findScreening(uploadId: string) {
  return getD1()
    .prepare("SELECT * FROM academy_media_screenings WHERE upload_id=?")
    .bind(uploadId)
    .first<Screening>();
}

/** No content classifier is configured. Stream checks can only qualify a file for manual review. */
export async function runAcademyScreening(uploadId: string) {
  const db = getD1();
  const now = new Date().toISOString();
  const lease = new Date(Date.now() + 120_000).toISOString();
  const row = await db
    .prepare(
      `UPDATE academy_media_screenings SET status='running',attempts=attempts+1,revision=revision+1,lease_until=?,updated_at=?
    WHERE upload_id=? AND decision IS NULL AND attempts<3 AND datetime(next_attempt_at)<=datetime(?)
      AND (status IN ('pending','retry_wait') OR (status='running' AND datetime(lease_until)<=datetime(?)))
      AND EXISTS (SELECT 1 FROM academy_media_uploads u WHERE u.id=academy_media_screenings.upload_id AND u.status='quarantined' AND u.version=academy_media_screenings.media_version AND u.asset_id=academy_media_screenings.asset_id AND u.provider_asset_id=academy_media_screenings.provider_asset_id)
    RETURNING *`,
    )
    .bind(lease, now, uploadId, now, now)
    .first<Screening>();
  if (!row)
    throw new AcademyStudioInputError(
      "SCREENING_NOT_DUE",
      "Screening is already running, finished, or waiting for its next retry.",
      409,
    );
  let status: string;
  let findings: Array<{ code: string; detail: string }>;
  let error: string | null = null;
  try {
    const video = await getStreamVideo(row.provider_asset_id);
    const identity =
      video.uid === row.provider_asset_id && video.meta?.tngoAssetId === row.asset_id;
    const privacy = video.requireSignedURLs === true;
    const ready = video.readyToStream === true && video.status?.state === "ready";
    status = identity && privacy && ready ? "manual_required" : "blocked";
    findings = [
      {
        code: identity ? "IDENTITY_MATCH" : "IDENTITY_MISMATCH",
        detail: "Stream asset identity and upload metadata checked.",
      },
      {
        code: privacy ? "PRIVATE_DELIVERY" : "PRIVACY_MISMATCH",
        detail: "Signed playback requirement checked.",
      },
      {
        code: ready ? "ENCODE_READY" : "ENCODE_NOT_READY",
        detail: "Stream processing state checked.",
      },
      {
        code: "CONTENT_SCREENING_NOT_CONNECTED",
        detail:
          "No automated content classifier ran. Owner must watch the complete video and review rights before deciding.",
      },
    ];
  } catch (cause) {
    if (!(cause instanceof Error && (cause.name === "AbortError" || cause.name === "SyntaxError")))
      logError("academy.moderation.screen", cause);

    status = row.attempts >= 3 ? "failed" : "retry_wait";
    error = "STREAM_CHECK_UNAVAILABLE";
    findings = [
      {
        code: error,
        detail: "The provider check did not complete. No safe-content result was produced.",
      },
    ];
  }
  const next = new Date(
    Date.now() + Math.min(900, 60 * 2 ** (row.attempts - 1)) * 1000,
  ).toISOString();
  await db
    .prepare(
      `UPDATE academy_media_screenings SET status=?,findings_json=?,last_error=?,next_attempt_at=?,lease_until=NULL,revision=revision+1,updated_at=?
    WHERE upload_id=? AND status='running' AND revision=? AND decision IS NULL`,
    )
    .bind(
      status,
      JSON.stringify([
        ...(JSON.parse(row.findings_json) as Array<{ code: string; detail: string }>),
        ...findings.map((f) => ({ ...f, detail: `Attempt ${row.attempts}: ${f.detail}` })),
      ]),
      error,
      next,
      new Date().toISOString(),
      uploadId,
      row.revision,
    )
    .run();
  const current = await findScreening(uploadId);
  if (!current) throw new Error("SCREENING_MISSING");
  return screeningView(current);
}
export async function recoverAcademyScreenings() {
  const db = getD1();
  // A lost third lease is terminal. A late provider response cannot overwrite it.
  await db
    .prepare(
      `UPDATE academy_media_screenings SET status='failed',last_error='SCREENING_LEASE_EXHAUSTED',findings_json=json_insert(findings_json,'$[#]',json_object('code','SCREENING_LEASE_EXHAUSTED','detail','The final job lease expired without a result. No approval was produced.')),lease_until=NULL,revision=revision+1,updated_at=CURRENT_TIMESTAMP
    WHERE upload_id IN (SELECT upload_id FROM academy_media_screenings WHERE status='running' AND attempts>=3 AND decision IS NULL AND datetime(lease_until)<=CURRENT_TIMESTAMP ORDER BY lease_until,upload_id LIMIT 20)`,
    )
    .run();
  const rows = await db
    .prepare(
      `SELECT upload_id FROM academy_media_screenings WHERE decision IS NULL AND attempts<3
    AND datetime(next_attempt_at)<=CURRENT_TIMESTAMP AND (status IN ('pending','retry_wait') OR (status='running' AND datetime(lease_until)<=CURRENT_TIMESTAMP))
    ORDER BY next_attempt_at,upload_id LIMIT 3`,
    )
    .all<{ upload_id: string }>();
  const results = await Promise.allSettled(
    rows.results.map((row) => runAcademyScreening(row.upload_id)),
  );
  return {
    checked: results.length,
    manualRequired: results.filter(
      (r) => r.status === "fulfilled" && r.value.status === "manual_required",
    ).length,
    errors: results.filter((r) => r.status === "rejected").length,
  };
}
