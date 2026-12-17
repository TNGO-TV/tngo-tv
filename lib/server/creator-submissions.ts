import { readPageCursor, cursorPage } from "../domain/page-cursor";
import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import {
  creatorPaidEntitlementBinds,
  creatorPaidEntitlementSql,
  getCreatorEntitlement,
} from "./creator-entitlement";
import {
  BrandStudioInputError,
  channelAuditStatement,
  type BrandStudioChannel,
  type BrandStudioPrincipal,
} from "./brand-studio";
import { sha256Hex } from "./crypto";
import { actorUserId } from "./request";
import { REMOVAL_REASON_REQUIRED, storedReviewStatus } from "../domain/content-check";
import {
  SponsorReadError,
  sponsorReadSettings,
  storedSponsorReads,
  validateSponsorReads,
  type SponsorRead,
} from "../domain/sponsor-reads";
import { wroteRow } from "./d1-changes";

export type CreatorSubmissionInput = {
  mediaId?: unknown;
  action?: unknown;
  version?: unknown;
  title?: unknown;
  synopsis?: unknown;
  revisionNotes?: unknown;
  captionStatus?: unknown;
  captionText?: unknown;
  captionReason?: unknown;
  reviewNote?: unknown;
  sponsorReads?: unknown;
  sponsorReadsDeclared?: unknown;
  sponsorReadsChecked?: unknown;
};
type Content = {
  title: string;
  synopsis: string;
  revisionNotes: string;
  captionStatus: "missing" | "provided" | "not_required";
  captionText: string;
  captionReason: string;
  /** The creator's marked in-video sponsor reads, in order. */
  sponsorReads: SponsorRead[];
  /** The creator answered the sponsor-read question ("none" is an answer). */
  sponsorReadsDeclared: boolean;
};
type Row = Omit<Content, "sponsorReads" | "sponsorReadsDeclared"> & {
  sponsorReads: string;
  sponsorReadsDeclared: number;
  channelType: string;
  durationMs: number | null;
  id: string;
  mediaId: string;
  sourceTitle: string;
  status: "draft" | "submitted" | "changes_requested" | "approved";
  version: number;
  draftRevision: number;
  submittedRevision: number | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewNote: string;
  updatedAt: string;
  playbackReady: number;
  rightsReady: number;
  releaseConsentReady: number;
  mediaFingerprint: string | null;
  submittedMediaFingerprint: string | null;
  contentSha256: string;
  submittedTitle: string | null;
  submittedSynopsis: string | null;
  submittedRevisionNotes: string | null;
  submittedCaptionStatus: Content["captionStatus"] | null;
  submittedCaptionText: string | null;
  submittedCaptionReason: string | null;
  submittedSponsorReads: string | null;
};
type Scope = { principal: BrandStudioPrincipal; channel: BrandStudioChannel };
const privateHeaders = { "cache-control": "private, no-store" };
export function creatorSubmissionResponse(value: unknown, status = 200) {
  return Response.json(value, { status, headers: privateHeaders });
}

// Match the existing signed private player gate. No provider requests, public URLs, or
// editorial mutations happen in this workflow; clearing is only a content-check receipt.
const mediaJoins = `FROM official_channel_media media
 LEFT JOIN media_uploads upload ON upload.organization_id=media.organization_id AND upload.channel_id=media.channel_id
   AND upload.target_media_id=media.id AND upload.asset_id=media.archive_asset_id
 LEFT JOIN media_assets asset ON asset.id=upload.asset_id AND asset.organization_id=upload.organization_id`;
const rightsSql = `upload.rights_confirmed=1 AND length(trim(upload.rights_owner))>0 AND upload.music_rights_status IN ('none','owned','licensed')`;
const muxPlaybackSql = `asset.status='ready' AND asset.video_provider='mux' AND asset.stream_access_policy='signed_required'
 AND media.media_kind='video' AND media.automatic_publish=0 AND media.automatic_syndication=0
 AND ((media.inclusion_status='included_private' AND media.release_status='draft_only') OR (media.inclusion_status='included_public' AND media.release_status='public_preview'))
 AND asset.kind='video_master' AND asset.archive_provider='r2_owned' AND upload.status='archive_validated'
 AND upload.archive_verification_status='verified' AND upload.archive_verified_at IS NOT NULL
 AND EXISTS(SELECT 1 FROM media_asset_mux_playback mux WHERE mux.asset_id=asset.id AND mux.organization_id=asset.organization_id
   AND mux.mux_asset_id=asset.provider_asset_id AND mux.status='ready' AND mux.playback_policy='signed')
 AND EXISTS(SELECT 1 FROM media_processing_jobs job WHERE job.asset_id=asset.id AND job.organization_id=asset.organization_id
   AND job.job_type='adaptive_package' AND job.provider='mux' AND job.status='ready')
 AND EXISTS(SELECT 1 FROM media_asset_video_metadata metadata WHERE metadata.asset_id=asset.id AND metadata.organization_id=asset.organization_id AND metadata.provider_asset_id=asset.provider_asset_id)
 AND EXISTS(SELECT 1 FROM official_channel_media_playback playback WHERE playback.media_id=media.id AND playback.playback_status='stream_ready' AND playback.source_kind='mux')`;
const playbackSql = `(${muxPlaybackSql})`;
const fingerprintSql = `json_object('assetId',asset.id,'assetUpdatedAt',asset.updated_at,'kind',asset.kind,'archiveProvider',asset.archive_provider,'storageKey',asset.storage_key,'byteSize',asset.byte_size,'sha256',asset.sha256,'providerAssetId',asset.provider_asset_id,
 'uploadId',upload.id,'rightsOwner',upload.rights_owner,'rightsConfirmed',upload.rights_confirmed,'musicRights',upload.music_rights_status,
 'territory',upload.territory,'commercialDisclosure',upload.commercial_disclosure,'publicReleaseConfirmed',upload.public_release_confirmed,
 'declaration', (SELECT declaration.id || ':' || declaration.declaration_sha256 FROM media_rights_declarations declaration
   WHERE declaration.upload_id=upload.id AND declaration.organization_id=upload.organization_id ORDER BY declaration.declaration_version DESC LIMIT 1))`;
const mediaScopeSql = `media.id=s.media_id AND media.organization_id=s.organization_id AND media.channel_id=s.channel_id`;
const selectSql = `SELECT s.id,s.media_id AS mediaId,media.title AS sourceTitle,s.status,s.version,s.draft_revision AS draftRevision,
 s.submitted_revision AS submittedRevision,s.submitted_at AS submittedAt,s.reviewed_at AS reviewedAt,s.review_note AS reviewNote,s.updated_at AS updatedAt,
 s.submitted_media_fingerprint AS submittedMediaFingerprint,
 revision.title,revision.synopsis,revision.revision_notes AS revisionNotes,revision.caption_status AS captionStatus,
 revision.caption_text AS captionText,revision.caption_reason AS captionReason,revision.content_sha256 AS contentSha256,
 revision.sponsor_reads AS sponsorReads,revision.sponsor_reads_declared AS sponsorReadsDeclared,submitted.sponsor_reads AS submittedSponsorReads,
 (SELECT channel.channel_type FROM channels channel WHERE channel.id=s.channel_id AND channel.organization_id=s.organization_id) AS channelType,
 (SELECT metadata.duration_ms FROM media_asset_video_metadata metadata WHERE metadata.asset_id=asset.id AND metadata.organization_id=asset.organization_id AND metadata.provider_asset_id=asset.provider_asset_id) AS durationMs,
 submitted.title AS submittedTitle,submitted.synopsis AS submittedSynopsis,submitted.revision_notes AS submittedRevisionNotes,
 submitted.caption_status AS submittedCaptionStatus,submitted.caption_text AS submittedCaptionText,submitted.caption_reason AS submittedCaptionReason,
 CASE WHEN upload.public_release_confirmed=1 THEN 1 ELSE 0 END AS releaseConsentReady,
 CASE WHEN ${rightsSql} THEN 1 ELSE 0 END AS rightsReady,CASE WHEN ${playbackSql} THEN 1 ELSE 0 END AS playbackReady,
 ${fingerprintSql} AS mediaFingerprint
 FROM creator_submissions s
 JOIN creator_submission_revisions revision ON revision.submission_id=s.id AND revision.revision=s.draft_revision
 LEFT JOIN creator_submission_revisions submitted ON submitted.submission_id=s.id AND submitted.revision=s.submitted_revision
 JOIN official_channel_media media ON ${mediaScopeSql}
 LEFT JOIN media_uploads upload ON upload.organization_id=media.organization_id AND upload.channel_id=media.channel_id
   AND upload.target_media_id=media.id AND upload.asset_id=media.archive_asset_id
 LEFT JOIN media_assets asset ON asset.id=upload.asset_id AND asset.organization_id=upload.organization_id`;

function sponsorSettings() {
  return sponsorReadSettings({
    TNGO_SPONSOR_READS_SHORT_MAX: env.TNGO_SPONSOR_READS_SHORT_MAX,
    TNGO_SPONSOR_READS_LONG_MAX: env.TNGO_SPONSOR_READS_LONG_MAX,
    TNGO_SPONSOR_READS_LONG_MINUTES: env.TNGO_SPONSOR_READS_LONG_MINUTES,
    TNGO_SPONSOR_READ_MAX_SECONDS: env.TNGO_SPONSOR_READ_MAX_SECONDS,
  });
}
/** The draft's stored content, as the editor and the next revision see it. */
function draftContent(row: Row): Content {
  return {
    title: row.title,
    synopsis: row.synopsis,
    revisionNotes: row.revisionNotes,
    captionStatus: row.captionStatus,
    captionText: row.captionText,
    captionReason: row.captionReason,
    sponsorReads: storedSponsorReads(row.sponsorReads),
    sponsorReadsDeclared: row.sponsorReadsDeclared === 1,
  };
}
/**
 * Creator videos must declare their sponsor reads before review: each read marked, within the
 * caps for the video's length, or an explicit "none". Business channels carry no creator reads.
 */
function sponsorReadsBlocker(row: Row) {
  if (row.channelType !== "creator") return null;
  if (row.sponsorReadsDeclared !== 1)
    return "Mark each sponsor read in the video, or confirm it has none.";
  try {
    validateSponsorReads(storedSponsorReads(row.sponsorReads), sponsorSettings(), row.durationMs);
    return null;
  } catch (reason) {
    if (reason instanceof SponsorReadError) return reason.message;
    throw reason;
  }
}
function item(row: Row) {
  const captionsReady = row.captionStatus === "provided" || row.captionStatus === "not_required";
  const playbackReady = row.playbackReady === 1;
  const rightsReady = row.rightsReady === 1;
  const releaseConsentReady = row.releaseConsentReady === 1;
  const submittedMediaMatches = Boolean(
    row.submittedMediaFingerprint && row.submittedMediaFingerprint === row.mediaFingerprint,
  );
  const sponsorBlocker = sponsorReadsBlocker(row);
  const sponsorReadsReady = sponsorBlocker === null;
  const readyToSubmit = captionsReady && playbackReady && rightsReady && sponsorReadsReady;
  return {
    id: row.id,
    mediaId: row.mediaId,
    sourceTitle: row.sourceTitle,
    status: row.status,
    version: row.version,
    draftRevision: row.draftRevision,
    submittedRevision: row.submittedRevision,
    title: row.title,
    synopsis: row.synopsis,
    revisionNotes: row.revisionNotes,
    captionStatus: row.captionStatus,
    captionText: row.captionText,
    captionReason: row.captionReason,
    sponsorReads: storedSponsorReads(row.sponsorReads),
    sponsorReadsDeclared: row.sponsorReadsDeclared === 1,
    sponsorReadsRequired: row.channelType === "creator",
    sponsorReadRules: sponsorSettings(),
    durationMs: row.durationMs,
    submittedAt: row.submittedAt,
    reviewedAt: row.reviewedAt,
    reviewNote: row.reviewNote,
    updatedAt: row.updatedAt,
    readiness: {
      captionsReady,
      playbackReady,
      rightsReady,
      releaseConsentReady,
      sponsorReadsReady,
      readyToSubmit,
      submittedMediaMatches,
      readyForRelease:
        row.status === "approved" && readyToSubmit && submittedMediaMatches && releaseConsentReady,
      blockers: [
        ...(!playbackReady ? ["Private playback is still being prepared."] : []),
        ...(!rightsReady ? ["Confirm the existing upload's ownership and music rights."] : []),
        ...(!captionsReady
          ? ["Provide WebVTT captions or explain why captions are not required."]
          : []),
        ...(sponsorBlocker ? [sponsorBlocker] : []),
      ],
    },
    submittedSnapshot:
      row.submittedRevision === null
        ? null
        : {
            revision: row.submittedRevision,
            title: row.submittedTitle,
            synopsis: row.submittedSynopsis,
            revisionNotes: row.submittedRevisionNotes,
            captionStatus: row.submittedCaptionStatus,
            captionText: row.submittedCaptionText,
            captionReason: row.submittedCaptionReason,
            sponsorReads: storedSponsorReads(row.submittedSponsorReads),
            submittedAt: row.submittedAt,
          },
  };
}
type HistoryEntry = {
  id: string;
  action: "created" | "saved" | "submitted" | "changes_requested" | "approved";
  revision: number;
  occurredAt: string;
  note: string;
};
type HistoryRow = HistoryEntry & { submissionId: string; totalHistory: number };
async function itemsWithHistory(db: D1Database, channelId: string, rows: Row[]) {
  if (!rows.length) return [];
  // One set query for the selected channel items, not one query per submission.
  // json_each keeps the bounded 200-item list below D1's SQL parameter limit.
  const ids = JSON.stringify(rows.map((row) => row.id));
  const scope = `s.organization_id='org_tngo' AND s.channel_id=? AND s.id IN (SELECT value FROM json_each(?))`;
  const histories = await db
    .prepare(
      `WITH history AS (
    SELECT r.submission_id AS submissionId,'revision:' || r.submission_id || ':' || r.revision AS id,
      CASE WHEN r.revision=1 THEN 'created' ELSE 'saved' END AS action,
      r.revision,r.created_at AS occurredAt,r.revision_notes AS note,0 AS actionOrder
    FROM creator_submissions s JOIN creator_submission_revisions r ON r.submission_id=s.id WHERE ${scope}
    UNION ALL
    SELECT e.submission_id AS submissionId,e.id,e.action,e.revision,e.created_at AS occurredAt,e.review_note AS note,
      CASE WHEN e.action='submitted' THEN 1 ELSE 2 END AS actionOrder
    FROM creator_submissions s JOIN creator_submission_events e ON e.submission_id=s.id WHERE ${scope}
  ), ranked AS (
    SELECT *,ROW_NUMBER() OVER (PARTITION BY submissionId ORDER BY occurredAt DESC,revision DESC,actionOrder DESC,id DESC) AS historyRank,
      COUNT(*) OVER (PARTITION BY submissionId) AS totalHistory FROM history
  ) SELECT submissionId,id,action,revision,occurredAt,note,totalHistory FROM ranked WHERE historyRank<=100
    ORDER BY submissionId ASC,occurredAt ASC,revision ASC,actionOrder ASC,id ASC`,
    )
    .bind(channelId, ids, channelId, ids)
    .all<HistoryRow>();
  const bySubmission = new Map<string, { history: HistoryEntry[]; historyTruncated: boolean }>();
  for (const row of histories.results) {
    const group = bySubmission.get(row.submissionId) ?? {
      history: [],
      historyTruncated: row.totalHistory > 100,
    };
    group.history.push({
      id: row.id,
      action: row.action,
      revision: row.revision,
      occurredAt: row.occurredAt,
      note: row.note,
    });
    bySubmission.set(row.submissionId, group);
  }
  return rows.map((row) => ({
    ...item(row),
    ...(bySubmission.get(row.id) ?? { history: [], historyTruncated: false }),
  }));
}
async function readRow(db: D1Database, channelId: string, id: string) {
  const row = await db
    .prepare(`${selectSql} WHERE s.organization_id='org_tngo' AND s.channel_id=? AND s.id=?`)
    .bind(channelId, id)
    .first<Row>();
  if (!row)
    throw new BrandStudioInputError(
      "SUBMISSION_NOT_FOUND",
      "This submission is outside the channel.",
      404,
    );
  return row;
}
export async function listCreatorSubmissions(channelId: string, cursor?: string | null) {
  const db = getD1();
  const scope = `submissions:${channelId}`;
  const after = readPageCursor(cursor, scope, () => {
    throw new BrandStudioInputError("INVALID_CURSOR", "Refresh the submission list.", 400);
  });
  const rows = await db
    .prepare(
      `${selectSql} WHERE s.organization_id='org_tngo' AND s.channel_id=? AND (? IS NULL OR s.updated_at<? OR (s.updated_at=? AND s.id<?)) ORDER BY s.updated_at DESC,s.id DESC LIMIT 201`,
    )
    .bind(channelId, after?.[0] ?? null, after?.[0] ?? null, after?.[0] ?? null, after?.[1] ?? null)
    .all<Row>();
  const page = cursorPage(rows.results, 200, scope, (row) => [row.updatedAt, row.id]);
  return { items: await itemsWithHistory(db, channelId, page), nextCursor: page.nextCursor };
}
function text(value: unknown, field: string, max: number, fallback = "") {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || value.length > max || value.includes("\0"))
    throw new BrandStudioInputError("SUBMISSION_FIELD_INVALID", `${field} is invalid or too long.`);
  return value.trim();
}
function validateVtt(value: string) {
  if (new TextEncoder().encode(value).byteLength > 48 * 1024)
    throw new BrandStudioInputError("CAPTIONS_TOO_LARGE", "Captions must fit within 48 KiB.");
  const blocks = value.replace(/\r\n?/g, "\n").split(/\n{2,}/);
  if (!/^WEBVTT(?:[ \t][^\n]*)?$/.test(blocks[0]))
    throw new BrandStudioInputError(
      "CAPTIONS_INVALID",
      "Captions must start with WEBVTT and a blank line.",
    );
  const timestamp = (part: string) => {
    const match = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/.exec(part);
    return match
      ? Number(match[1] ?? 0) * 3600000 +
          Number(match[2]) * 60000 +
          Number(match[3]) * 1000 +
          Number(match[4])
      : NaN;
  };
  let count = 0;
  for (const block of blocks.slice(1)) {
    if (/^NOTE(?:[ \t\n]|$)/.test(block)) continue;
    const lines = block.split("\n");
    const timeLine = lines[0]?.includes("-->") ? 0 : 1;
    const cue = /^(\S+) --> (\S+)(?:[ \t].*)?$/.exec(lines[timeLine] ?? "");
    if (
      !cue ||
      !(timestamp(cue[2]) > timestamp(cue[1])) ||
      !lines
        .slice(timeLine + 1)
        .join("\n")
        .trim()
    ) {
      throw new BrandStudioInputError(
        "CAPTIONS_INVALID",
        "Every caption needs a valid time range and caption text.",
      );
    }
    count++;
  }
  if (!count)
    throw new BrandStudioInputError("CAPTIONS_INVALID", "Include at least one timed caption.");
}
function content(
  payload: CreatorSubmissionInput,
  current: Content,
  durationMs?: number | null,
): Content {
  const title = text(payload.title, "Title", 200, current.title);
  if (!title) throw new BrandStudioInputError("SUBMISSION_TITLE_REQUIRED", "Enter a title.");
  const captionStatus =
    payload.captionStatus === undefined ? current.captionStatus : payload.captionStatus;
  if (
    captionStatus !== "missing" &&
    captionStatus !== "provided" &&
    captionStatus !== "not_required"
  )
    throw new BrandStudioInputError("CAPTION_STATUS_INVALID", "Choose a caption readiness state.");
  let captionText = text(payload.captionText, "Caption text", 48 * 1024, current.captionText);
  let captionReason = text(payload.captionReason, "Caption reason", 1000, current.captionReason);
  if (captionStatus === "provided") {
    validateVtt(captionText);
    captionReason = "";
  } else if (captionStatus === "not_required") {
    if (!captionReason)
      throw new BrandStudioInputError(
        "CAPTION_REASON_REQUIRED",
        "Explain why captions are not required.",
      );
    captionText = "";
  } else {
    captionText = "";
    captionReason = "";
  }
  let sponsorReads = current.sponsorReads;
  if (payload.sponsorReads !== undefined) {
    try {
      sponsorReads = validateSponsorReads(payload.sponsorReads, sponsorSettings(), durationMs);
    } catch (reason) {
      if (reason instanceof SponsorReadError)
        throw new BrandStudioInputError(reason.code, reason.message);
      throw reason;
    }
  }
  if (
    payload.sponsorReadsDeclared !== undefined &&
    typeof payload.sponsorReadsDeclared !== "boolean"
  )
    throw new BrandStudioInputError(
      "SPONSOR_READS_DECLARATION_INVALID",
      "Say whether the video has sponsor reads.",
    );
  // Marking a read answers the question; clearing the answer also clears the marks.
  const sponsorReadsDeclared =
    sponsorReads.length > 0 ||
    (payload.sponsorReadsDeclared === undefined
      ? current.sponsorReadsDeclared
      : payload.sponsorReadsDeclared);
  return {
    title,
    synopsis: text(payload.synopsis, "Synopsis", 4000, current.synopsis),
    revisionNotes: text(payload.revisionNotes, "Revision notes", 2000, current.revisionNotes),
    captionStatus,
    captionText,
    captionReason,
    sponsorReads,
    sponsorReadsDeclared,
  };
}
function validateFields(payload: CreatorSubmissionInput, allowed: string[]) {
  if (Object.keys(payload).some((key) => !allowed.includes(key)))
    throw new BrandStudioInputError(
      "SUBMISSION_FIELD_UNKNOWN",
      "The request contains fields that cannot be changed by this action.",
    );
}
// Authorization can be revoked between route authentication and the D1 batch.
// Bind the original authenticated account, role and workspace inside the write itself.
function mutationAuthority(scope: Scope) {
  const workspace = `EXISTS (SELECT 1 FROM channel_studio_workspaces workspace
    WHERE workspace.organization_id='org_tngo' AND workspace.channel_id=? AND workspace.status='active')`;
  if (scope.principal.isOwner && scope.channel.role === "owner") {
    return {
      clause: `${workspace} AND EXISTS (SELECT 1 FROM organization_memberships membership
      WHERE membership.organization_id='org_tngo' AND membership.user_email=? AND membership.status='active'
        AND membership.role IN ('owner','platform_owner'))`,
      binds: [scope.channel.id, scope.principal.actor],
    };
  }
  return {
    clause: `${workspace} AND EXISTS (SELECT 1 FROM channel_memberships membership
    WHERE membership.organization_id='org_tngo' AND membership.channel_id=? AND membership.user_email=?
      AND membership.account_user_id=? AND membership.status='active' AND membership.role=?
      AND membership.role IN ('brand_editor','brand_admin'))`,
    binds: [
      scope.channel.id,
      scope.channel.id,
      scope.principal.actor,
      actorUserId(),
      scope.channel.role,
    ],
  };
}
async function creatorChannelRequiresPayment(db: D1Database, channelId: string) {
  return Boolean(
    await db
      .prepare(
        "SELECT 1 AS creator FROM channels WHERE id=? AND organization_id='org_tngo' AND channel_type='creator'",
      )
      .bind(channelId)
      .first(),
  );
}
function guardSql() {
  return `EXISTS (SELECT 1 FROM creator_submissions WHERE id=? AND organization_id='org_tngo' AND channel_id=? AND mutation_id=?)`;
}
function revisionStatement(
  db: D1Database,
  id: string,
  revision: number,
  data: Content,
  hash: string,
  actor: string,
  now: string,
  channelId: string,
  mutationId: string,
) {
  return db
    .prepare(
      `INSERT INTO creator_submission_revisions
    (submission_id,revision,title,synopsis,revision_notes,caption_status,caption_text,caption_reason,sponsor_reads,sponsor_reads_declared,content_sha256,created_by,created_at)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${guardSql()}`,
    )
    .bind(
      id,
      revision,
      data.title,
      data.synopsis,
      data.revisionNotes,
      data.captionStatus,
      data.captionText,
      data.captionReason,
      JSON.stringify(data.sponsorReads),
      data.sponsorReadsDeclared ? 1 : 0,
      hash,
      actor,
      now,
      id,
      channelId,
      mutationId,
    );
}
export async function createCreatorSubmission(
  scope: Scope,
  request: Request,
  payload: CreatorSubmissionInput,
) {
  validateFields(payload, ["mediaId", "title", "synopsis"]);
  const db = getD1();
  const mediaId = text(payload.mediaId, "Media identity", 200);
  const media = await db
    .prepare(
      `SELECT title,description AS synopsis FROM official_channel_media WHERE id=? AND organization_id='org_tngo' AND channel_id=? AND media_kind='video' AND automatic_publish=0 AND automatic_syndication=0`,
    )
    .bind(mediaId, scope.channel.id)
    .first<{ title: string; synopsis: string }>();
  if (!media)
    throw new BrandStudioInputError(
      "SUBMISSION_MEDIA_NOT_FOUND",
      "Choose an existing film from this channel.",
      404,
    );
  const existing = await db
    .prepare(
      `SELECT id FROM creator_submissions WHERE organization_id='org_tngo' AND channel_id=? AND media_id=?`,
    )
    .bind(scope.channel.id, mediaId)
    .first<{ id: string }>();
  if (existing)
    throw new BrandStudioInputError(
      "SUBMISSION_EXISTS",
      "A submission already exists for this film. Open its current revision.",
      409,
    );
  const data = content(payload, {
    title: media.title.trim().slice(0, 200),
    synopsis: media.synopsis.trim().slice(0, 4000),
    revisionNotes: "",
    captionStatus: "missing",
    captionText: "",
    captionReason: "",
    sponsorReads: [],
    sponsorReadsDeclared: false,
  });
  const now = new Date().toISOString(),
    id = `submission_${crypto.randomUUID()}`,
    mutationId = crypto.randomUUID();
  const hash = await sha256Hex(JSON.stringify(data));
  const authority = mutationAuthority(scope);
  const audit = await channelAuditStatement(db, {
    actor: scope.principal.actor,
    actorRole: scope.channel.role,
    channelId: scope.channel.id,
    action: "creator_submission.created",
    entityType: "creator_submission",
    entityId: id,
    request,
    payload: { mediaId, revision: 1, contentSha256: hash },
    guard: { clause: guardSql(), binds: [id, scope.channel.id, mutationId] },
  });
  try {
    const results = await db.batch([
      db
        .prepare(
          `INSERT INTO creator_submissions (id,organization_id,channel_id,media_id,created_by,updated_by,mutation_id,created_at,updated_at) SELECT ?,'org_tngo',?,?,?,?,?,?,? WHERE ${authority.clause}`,
        )
        .bind(
          id,
          scope.channel.id,
          mediaId,
          scope.principal.actor,
          scope.principal.actor,
          mutationId,
          now,
          now,
          ...authority.binds,
        ),
      revisionStatement(
        db,
        id,
        1,
        data,
        hash,
        scope.principal.actor,
        now,
        scope.channel.id,
        mutationId,
      ),
      audit,
    ]);
    if (results.some((result) => !wroteRow(result)))
      throw new BrandStudioInputError(
        "SUBMISSION_ACCESS_CHANGED",
        "Channel access changed before the draft could be created.",
        403,
      );
  } catch (reason) {
    if (String(reason).includes("UNIQUE constraint failed: creator_submissions.organization_id"))
      throw new BrandStudioInputError(
        "SUBMISSION_EXISTS",
        "A submission already exists for this film. Refresh the queue.",
        409,
      );
    throw reason;
  }
  return {
    item: (
      await itemsWithHistory(db, scope.channel.id, [await readRow(db, scope.channel.id, id)])
    )[0],
  };
}
export async function mutateCreatorSubmission(
  scope: Scope,
  request: Request,
  id: string,
  payload: CreatorSubmissionInput,
) {
  const db = getD1(),
    row = await readRow(db, scope.channel.id, id);
  if (!Number.isSafeInteger(payload.version) || payload.version !== row.version)
    throw new BrandStudioInputError(
      "SUBMISSION_VERSION_CONFLICT",
      "This submission changed. Refresh before trying again.",
      409,
    );
  const action = payload.action;
  if (typeof action !== "string" || !["save", "submit", "remove", "clear"].includes(action))
    throw new BrandStudioInputError(
      "SUBMISSION_ACTION_INVALID",
      "Choose a supported submission action.",
    );
  validateFields(
    payload,
    action === "save"
      ? [
          "action",
          "version",
          "title",
          "synopsis",
          "revisionNotes",
          "captionStatus",
          "captionText",
          "captionReason",
          "sponsorReads",
          "sponsorReadsDeclared",
        ]
      : action === "submit"
        ? ["action", "version"]
        : action === "clear"
          ? ["action", "version", "reviewNote", "sponsorReadsChecked"]
          : ["action", "version", "reviewNote"],
  );
  // TNGO's content check: "clear" or "remove" as illegal (lib/domain/content-check.ts).
  const review = action === "clear" || action === "remove";
  if (review && (!scope.principal.isOwner || scope.channel.role !== "owner"))
    throw new BrandStudioInputError(
      "SUBMISSION_OWNER_REQUIRED",
      "Only TNGO runs the content check.",
      403,
    );
  if (
    (review && row.status !== "submitted") ||
    (action === "save" && row.status === "submitted") ||
    (action === "submit" &&
      (row.status !== "draft" || row.draftRevision <= (row.submittedRevision ?? 0)))
  ) {
    throw new BrandStudioInputError(
      "SUBMISSION_STATE_CONFLICT",
      "Save a new draft, and submit it before the content check.",
      409,
    );
  }
  const now = new Date().toISOString(),
    mutationId = crypto.randomUUID();
  const statements: D1PreparedStatement[] = [];
  const authority = mutationAuthority(scope);
  let nextRevision = row.draftRevision,
    hash = row.contentSha256;
  const reviewNote = review ? text(payload.reviewNote, "Reason for removal", 2000) : row.reviewNote;
  if (action === "remove" && !reviewNote)
    throw new BrandStudioInputError("SUBMISSION_FEEDBACK_REQUIRED", REMOVAL_REASON_REQUIRED);
  if (action === "save") {
    const data = content(payload, draftContent(row), row.durationMs);
    hash = await sha256Hex(JSON.stringify(data));
    if (hash === row.contentSha256)
      throw new BrandStudioInputError(
        "SUBMISSION_NO_CHANGES",
        "Change the draft or revision notes before saving a new revision.",
        409,
      );
    nextRevision++;
    statements.push(
      db
        .prepare(
          `UPDATE creator_submissions SET status='draft',draft_revision=draft_revision+1,version=version+1,updated_by=?,updated_at=?,mutation_id=?
      WHERE id=? AND organization_id='org_tngo' AND channel_id=? AND version=? AND status<>'submitted' AND ${authority.clause}`,
        )
        .bind(
          scope.principal.actor,
          now,
          mutationId,
          id,
          scope.channel.id,
          row.version,
          ...authority.binds,
        ),
    );
    statements.push(
      revisionStatement(
        db,
        id,
        nextRevision,
        data,
        hash,
        scope.principal.actor,
        now,
        scope.channel.id,
        mutationId,
      ),
    );
  } else {
    const mustBeReady = action === "submit" || action === "clear";
    if (mustBeReady && !item(row).readiness.readyToSubmit)
      throw new BrandStudioInputError(
        "SUBMISSION_NOT_READY",
        "Resolve playback, rights and caption readiness before continuing.",
        409,
      );
    if (action === "clear" && !item(row).readiness.submittedMediaMatches)
      throw new BrandStudioInputError(
        "SUBMISSION_MEDIA_CHANGED",
        "Media or rights changed after submission. Request a new revision.",
        409,
      );
    // The review confirms the creator marked every sponsor read; an unmarked read is sent back.
    if (action === "clear" && row.channelType === "creator" && payload.sponsorReadsChecked !== true)
      throw new BrandStudioInputError(
        "SPONSOR_READS_CHECK_REQUIRED",
        "Confirm every sponsor read in the video is marked, or send the video back.",
        409,
      );
    if (action === "clear" && row.releaseConsentReady !== 1)
      throw new BrandStudioInputError(
        "SUBMISSION_RELEASE_CONSENT_REQUIRED",
        "Record explicit public release consent on the upload before marking it ready for Studio release.",
        409,
      );
    // Creator channels are a paid service: submitting for review needs a paid current period.
    const paidGuard =
      action === "submit"
        ? ` AND (NOT EXISTS (SELECT 1 FROM channels paid_channel WHERE paid_channel.id=creator_submissions.channel_id AND paid_channel.organization_id='org_tngo' AND paid_channel.channel_type='creator') OR ${creatorPaidEntitlementSql})`
        : "";
    const paidBinds = action === "submit" ? [...creatorPaidEntitlementBinds(scope.channel.id)] : [];
    if (
      action === "submit" &&
      (await creatorChannelRequiresPayment(db, scope.channel.id)) &&
      !(await getCreatorEntitlement(db, scope.channel.id)).active
    ) {
      throw new BrandStudioInputError(
        "CREATOR_SUBSCRIPTION_REQUIRED",
        "An active, paid USD 100 monthly Creator subscription is required before submitting films for review. Open Account → Billing to start or renew it.",
        402,
      );
    }
    const status =
      action === "submit"
        ? "submitted"
        : storedReviewStatus(action === "clear" ? "cleared" : "removed");
    const currentMedia = `EXISTS (SELECT 1 ${mediaJoins} WHERE media.id=creator_submissions.media_id AND media.organization_id=creator_submissions.organization_id AND media.channel_id=creator_submissions.channel_id AND ${rightsSql} AND ${playbackSql} ${action === "clear" ? "AND upload.public_release_confirmed=1" : ""} AND ${fingerprintSql}=?)`;
    statements.push(
      db
        .prepare(
          `UPDATE creator_submissions SET status=?,version=version+1,updated_by=?,updated_at=?,mutation_id=?,
      ${action === "submit" ? "submitted_revision=draft_revision,submitted_at=?,submitted_media_fingerprint=?,reviewed_at=NULL,review_note=''" : "reviewed_at=?,review_note=?"}
      WHERE id=? AND organization_id='org_tngo' AND channel_id=? AND version=? AND status=? AND ${authority.clause} ${mustBeReady ? `AND ${currentMedia}` : ""}${paidGuard}`,
        )
        .bind(
          status,
          scope.principal.actor,
          now,
          mutationId,
          ...(action === "submit" ? [now, row.mediaFingerprint] : [now, reviewNote]),
          id,
          scope.channel.id,
          row.version,
          row.status,
          ...authority.binds,
          ...(mustBeReady ? [row.mediaFingerprint] : []),
          ...paidBinds,
        ),
    );
    statements.push(
      db
        .prepare(
          `INSERT INTO creator_submission_events (id,submission_id,revision,action,actor_email,review_note,media_fingerprint,created_at)
      SELECT ?,?,?,?,?,?,?,? WHERE ${guardSql()}`,
        )
        .bind(
          `submission_event_${crypto.randomUUID()}`,
          id,
          row.draftRevision,
          status,
          scope.principal.actor,
          action === "submit" ? "" : reviewNote,
          action === "submit" ? row.mediaFingerprint : row.submittedMediaFingerprint,
          now,
          id,
          scope.channel.id,
          mutationId,
        ),
    );
  }
  statements.push(
    await channelAuditStatement(db, {
      actor: scope.principal.actor,
      actorRole: scope.channel.role,
      channelId: scope.channel.id,
      action: `creator_submission.${action}`,
      entityType: "creator_submission",
      entityId: id,
      request,
      payload: {
        mediaId: row.mediaId,
        revision: nextRevision,
        contentSha256: hash,
        publicationChanged: false,
      },
      guard: { clause: guardSql(), binds: [id, scope.channel.id, mutationId] },
    }),
  );
  const results = await db.batch(statements);
  if (results.some((result) => !wroteRow(result)))
    throw new BrandStudioInputError(
      "SUBMISSION_VERSION_CONFLICT",
      "The submission, channel access or media readiness changed. Refresh before trying again.",
      409,
    );
  return {
    item: (
      await itemsWithHistory(db, scope.channel.id, [await readRow(db, scope.channel.id, id)])
    )[0],
  };
}

// Internal release adapter; private storage/rights fingerprints never enter a public DTO.
export const creatorPublicationMedia = {
  joins: mediaJoins,
  rightsSql,
  playbackSql,
  fingerprintSql,
};
export async function getCreatorReleaseCandidate(channelId: string, submissionId: string) {
  const row = await readRow(getD1(), channelId, submissionId);
  return { row, ready: item(row).readiness.readyForRelease };
}
