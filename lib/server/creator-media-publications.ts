import { actorUserId } from "./request";
import { getD1 } from "../../db";
import { BrandStudioInputError, channelAuditStatement } from "./brand-studio";
import { creatorPublicationMedia, getCreatorReleaseCandidate } from "./creator-submissions";
import {
  creatorPaidEntitlementBinds,
  creatorPaidEntitlementSql,
  getCreatorEntitlement,
} from "./creator-entitlement";
import { getCreatorPublicProfile, getPublishedCreatorProfile } from "./creator-public-profiles";
import { shortFormEligibleSql } from "./short-form-video";
import {
  creatorRetainedOriginalSql,
  creatorPublicationFingerprintSql,
  getCreatorPublicationCustody,
} from "./creator-media-custody";
import { wroteRow } from "./d1-changes";
type Input = {
  action?: unknown;
  expectedVersion?: unknown;
  expectedSubmissionVersion?: unknown;
  expectedReleaseVersion?: unknown;
  seriesTitle?: unknown;
  videoFormat?: unknown;
};
type Publication = { version: number; status: string; seriesTitle: string; videoFormat: string };
function error(code: string, message: string, status = 409): never {
  throw new BrandStudioInputError(code, message, status);
}
const version = (value: unknown, minimum = 0) => {
  if (!Number.isSafeInteger(value) || Number(value) < minimum)
    error("CREATOR_RELEASE_VERSION_REQUIRED", "Refresh the exact release before changing it.");
  return Number(value);
};
async function context(submissionId: string) {
  const row = await getD1()
    .prepare(
      `SELECT s.channel_id AS channelId,s.media_id AS mediaId,c.slug,c.version AS channelVersion,m.release_version AS releaseVersion
 FROM creator_submissions s JOIN channels c ON c.id=s.channel_id AND c.organization_id=s.organization_id
 JOIN official_channel_media m ON m.id=s.media_id AND m.channel_id=s.channel_id AND m.organization_id=s.organization_id
 WHERE s.id=? AND s.organization_id='org_tngo' AND c.channel_type='creator'`,
    )
    .bind(submissionId)
    .first<{
      channelId: string;
      mediaId: string;
      slug: string;
      channelVersion: number;
      releaseVersion: number;
    }>();
  if (!row) error("CREATOR_RELEASE_NOT_FOUND", "Creator submission not found.", 404);
  return row;
}
export async function getCreatorPublication(submissionId: string) {
  const scope = await context(submissionId);
  const [candidate, publication, identity, custody, entitlement] = await Promise.all([
    getCreatorReleaseCandidate(scope.channelId, submissionId),
    getD1()
      .prepare(
        "SELECT version,status,series_title AS seriesTitle,video_format AS videoFormat FROM creator_media_publications WHERE media_id=? AND organization_id='org_tngo'",
      )
      .bind(scope.mediaId)
      .first<Publication>(),
    getPublishedCreatorProfile(scope.slug),
    getCreatorPublicationCustody(scope.channelId, scope.mediaId),
    getCreatorEntitlement(getD1(), scope.channelId),
  ]);
  return {
    version: publication?.version ?? 0,
    status: publication?.status ?? "draft",
    seriesTitle: publication?.seriesTitle ?? "",
    videoFormat: publication?.videoFormat ?? "film",
    submissionVersion: candidate.row.version,
    releaseVersion: scope.releaseVersion,
    submissionRevision: candidate.row.submittedRevision,
    title: candidate.row.submittedTitle ?? candidate.row.title,
    synopsis: candidate.row.submittedSynopsis ?? candidate.row.synopsis,
    ready: Boolean(identity && candidate.ready && custody && entitlement.active),
    retainedOriginalReady: Boolean(custody),
    subscriptionActive: entitlement.active,
    profilePublished: Boolean(identity),
    watchPath: `/watch/films/${encodeURIComponent(scope.mediaId)}`,
  };
}
export async function reviewCreatorPublication(
  submissionId: string,
  actor: string,
  request: Request,
  input: Input,
) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    error("CREATOR_RELEASE_INVALID", "Send the exact release details.", 400);
  if (
    Object.keys(input).some(
      (key) =>
        ![
          "action",
          "expectedVersion",
          "expectedSubmissionVersion",
          "expectedReleaseVersion",
          "seriesTitle",
          "videoFormat",
        ].includes(key),
    )
  )
    error("CREATOR_RELEASE_FIELD_UNKNOWN", "Unsupported release field.", 400);
  if (input.action !== "publish" && input.action !== "withdraw")
    error("CREATOR_RELEASE_ACTION_INVALID", "Choose publish or withdraw.", 400);
  const expected = version(input.expectedVersion),
    expectedSubmission = version(input.expectedSubmissionVersion, 1),
    expectedRelease = version(input.expectedReleaseVersion, 1),
    publishing = input.action === "publish";
  const scope = await context(submissionId),
    db = getD1();
  const candidate = await getCreatorReleaseCandidate(scope.channelId, submissionId);
  const existing = await db
    .prepare(
      "SELECT version,status,series_title AS seriesTitle,video_format AS videoFormat FROM creator_media_publications WHERE media_id=? AND organization_id='org_tngo'",
    )
    .bind(scope.mediaId)
    .first<Publication>();
  if (
    (existing?.version ?? 0) !== expected ||
    candidate.row.version !== expectedSubmission ||
    scope.releaseVersion !== expectedRelease
  )
    error("CREATOR_RELEASE_CONFLICT", "This release changed. Refresh before continuing.");
  if (!publishing && !existing)
    error("CREATOR_RELEASE_NOT_FOUND", "No published release exists.", 404);
  if (input.seriesTitle !== undefined && typeof input.seriesTitle !== "string")
    error("CREATOR_RELEASE_SERIES_INVALID", "Use a text series title.", 400);
  const seriesTitle = typeof input.seriesTitle === "string" ? input.seriesTitle.trim() : "";
  if (seriesTitle.length > 100 || /[\u0000-\u001f\u007f]/.test(seriesTitle))
    error("CREATOR_RELEASE_SERIES_INVALID", "Use a series title up to 100 characters.", 400);
  const format = input.videoFormat ?? "film";
  if (format !== "film" && format !== "short_form")
    error("CREATOR_RELEASE_FORMAT_INVALID", "Choose film or Flares.", 400);
  const identity = publishing ? await getPublishedCreatorProfile(scope.slug) : null;
  const profile = publishing ? await getCreatorPublicProfile(scope.channelId) : null;
  if (publishing && (!identity || !candidate.ready))
    error(
      "CREATOR_RELEASE_NOT_READY",
      "Publish the reviewed Creator profile and approve the exact ready submission before release.",
    );
  const custodyFingerprint = publishing
    ? await getCreatorPublicationCustody(scope.channelId, scope.mediaId)
    : null;
  if (publishing && !custodyFingerprint)
    error("CREATOR_ORIGINAL_REQUIRED", "Retain and verify this exact original before publishing.");
  if (publishing && !(await getCreatorEntitlement(db, scope.channelId)).active)
    error(
      "CREATOR_SUBSCRIPTION_REQUIRED",
      "This Creator's USD 100 monthly subscription must be active and paid for the current period before release.",
      402,
    );
  const media = creatorPublicationMedia;
  const guard = `EXISTS(SELECT 1 FROM organization_memberships WHERE organization_id='org_tngo' AND account_user_id=? AND status='active' AND role IN ('owner','platform_owner'))
 AND EXISTS(SELECT 1 FROM creator_submissions s WHERE s.id=? AND s.organization_id='org_tngo' AND s.channel_id=? AND s.version=?)
 AND EXISTS(SELECT 1 FROM official_channel_media WHERE id=? AND organization_id='org_tngo' AND release_version=?)`;
  const guardBinds: Array<string | number> = [
    actorUserId(),
    submissionId,
    scope.channelId,
    expectedSubmission,
    scope.mediaId,
    expectedRelease,
  ];
  let readyGuard = "";
  if (publishing) {
    readyGuard = ` AND EXISTS(SELECT 1 FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
    JOIN channel_public_profiles p ON p.channel_id=c.id AND p.organization_id=c.organization_id
    WHERE c.id=? AND c.organization_id='org_tngo' AND c.channel_type='creator' AND c.version=? AND c.verification_status='verified' AND c.publishing_status='active'
    AND w.status='active' AND p.status='published' AND p.version=?)
   AND EXISTS(SELECT 1 FROM creator_submissions s WHERE s.id=? AND s.status='approved' AND s.submitted_revision=? AND s.submitted_media_fingerprint=?)
   AND EXISTS(SELECT 1 ${media.joins} WHERE media.id=? AND media.channel_id=? AND media.organization_id='org_tngo'
    AND ${media.rightsSql} AND ${media.playbackSql} AND upload.public_release_confirmed=1 AND ${media.fingerprintSql}=? AND ${creatorRetainedOriginalSql} AND ${creatorPublicationFingerprintSql}=? ${format === "short_form" ? "AND " + shortFormEligibleSql("asset") : "AND EXISTS (SELECT 1 FROM verified_studio_video_slots slot WHERE slot.asset_id=asset.id AND slot.slot='film')"})
   AND ${creatorPaidEntitlementSql}`;
    guardBinds.push(
      scope.channelId,
      scope.channelVersion,
      profile!.version,
      submissionId,
      candidate.row.submittedRevision!,
      candidate.row.submittedMediaFingerprint!,
      scope.mediaId,
      scope.channelId,
      candidate.row.submittedMediaFingerprint!,
      custodyFingerprint!,
    );
    guardBinds.push(...creatorPaidEntitlementBinds(scope.channelId));
  }
  const now = new Date().toISOString(),
    token = crypto.randomUUID();
  let write: D1PreparedStatement;
  if (publishing) {
    const select =
      "SELECT ?,'org_tngo',?,?,?,?,?,?,?,?,'published',?,?,?,?,?,? WHERE " + guard + readyGuard;
    write = db
      .prepare(
        `INSERT INTO creator_media_publications(media_id,organization_id,channel_id,submission_id,submission_revision,content_sha256,media_fingerprint,media_release_version,series_title,video_format,status,version,publication_token,published_by,published_at,updated_by,updated_at)
    ${select} ON CONFLICT(media_id) DO UPDATE SET submission_revision=excluded.submission_revision,content_sha256=excluded.content_sha256,media_fingerprint=excluded.media_fingerprint,media_release_version=excluded.media_release_version,
    series_title=excluded.series_title,video_format=excluded.video_format,status='published',version=excluded.version,publication_token=excluded.publication_token,published_by=excluded.published_by,published_at=excluded.published_at,updated_by=excluded.updated_by,updated_at=excluded.updated_at
    WHERE creator_media_publications.organization_id='org_tngo' AND creator_media_publications.submission_id=excluded.submission_id AND creator_media_publications.version=?`,
      )
      .bind(
        scope.mediaId,
        scope.channelId,
        submissionId,
        candidate.row.submittedRevision!,
        candidate.row.contentSha256,
        custodyFingerprint!,
        expectedRelease + 1,
        seriesTitle,
        format,
        expected + 1,
        token,
        actor,
        now,
        actor,
        now,
        ...guardBinds,
        expected,
      );
  } else {
    write = db
      .prepare(
        `UPDATE creator_media_publications SET status='withdrawn',version=version+1,publication_token=?,updated_by=?,updated_at=? WHERE media_id=? AND organization_id='org_tngo' AND version=? AND ${guard}`,
      )
      .bind(token, actor, now, scope.mediaId, expected, ...guardBinds);
  }
  const publicationGuard =
    "EXISTS(SELECT 1 FROM creator_media_publications WHERE media_id=? AND organization_id='org_tngo' AND version=? AND publication_token=?)";
  const guardPin = [scope.mediaId, expected + 1, token];
  const release = db
    .prepare(
      `UPDATE official_channel_media SET inclusion_status=?,release_status=?,public_approved_by=?,public_approved_at=?,release_version=release_version+1,updated_at=? WHERE id=? AND organization_id='org_tngo' AND release_version=? AND ${publicationGuard}`,
    )
    .bind(
      publishing ? "included_public" : "included_private",
      publishing ? "public_preview" : "draft_only",
      publishing ? actor : null,
      publishing ? now : null,
      now,
      scope.mediaId,
      expectedRelease,
      ...guardPin,
    );
  const audit = await channelAuditStatement(db, {
    actor,
    actorRole: "owner",
    channelId: scope.channelId,
    request,
    action: publishing ? "creator_media.published" : "creator_media.withdrawn",
    entityType: "creator_media_publication",
    entityId: scope.mediaId,
    payload: {
      publicationToken: token,
      submissionId,
      revision: candidate.row.submittedRevision,
      version: expected + 1,
      releaseVersion: expectedRelease + 1,
    },
    guard: { clause: publicationGuard, binds: guardPin },
  });
  const sentinel = db
    .prepare(
      `SELECT json(CASE WHEN ${publicationGuard} AND EXISTS(SELECT 1 FROM official_channel_media WHERE id=? AND release_version=?) AND EXISTS(SELECT 1 FROM channel_audit_events WHERE organization_id='org_tngo' AND entity_type='creator_media_publication' AND entity_id=? AND json_extract(payload_json,'$.publicationToken')=?) THEN '{}' ELSE 'release conflict' END)`,
    )
    .bind(...guardPin, scope.mediaId, expectedRelease + 1, scope.mediaId, token);
  try {
    const result = await db.batch([write, release, audit, sentinel]);
    if (result.slice(0, 3).some((row) => !wroteRow(row)))
      error("CREATOR_RELEASE_CONFLICT", "The reviewed release changed. Refresh before continuing.");
  } catch {
    error(
      "CREATOR_RELEASE_CONFLICT",
      "The reviewed release or access changed. Refresh before continuing.",
    );
  }
  return getCreatorPublication(submissionId);
}
