import { logError } from "./log";
import { getD1 } from "../../db";
import { issueRecordedVideoPlayback } from "./recorded-video-playback";
import { apiError } from "./request";
import { sha256Hex } from "./crypto";

type MediaIdentity = { publishedRevisionId: string; assetId: string; providerAssetId: string };
// Playback identity that prevents applying a stored seek position to replaced media.
export function academyLessonMediaRevision(media: MediaIdentity) {
  return sha256Hex(
    JSON.stringify([
      "academy_lesson_resume_v1",
      media.publishedRevisionId,
      media.assetId,
      "cloudflare_stream",
      media.providerAssetId,
    ]),
  );
}

export async function academyPlaybackResponse(courseId: string, lessonId: string | null) {
  const media = await getD1()
    .prepare(
      `
    SELECT asset.provider_asset_id AS providerAssetId,asset.id AS assetId,
      ${lessonId ? "revision.id" : "NULL"} AS publishedRevisionId
    FROM academy_courses course
    JOIN academy_media_uploads upload ON upload.course_id=course.programme_id AND upload.organization_id=course.organization_id
      AND upload.status='approved' AND upload.reviewed_by IS NOT NULL
      AND EXISTS (SELECT 1 FROM academy_media_screenings s WHERE s.upload_id=upload.id AND s.asset_id=upload.asset_id AND s.provider_asset_id=upload.provider_asset_id AND s.media_version=upload.version-1 AND s.decision='approve')
    JOIN media_assets asset ON asset.id=upload.asset_id AND asset.organization_id=upload.organization_id
      AND asset.status='ready' AND asset.video_provider='cloudflare_stream' AND asset.stream_access_policy='signed_required'
      AND asset.provider_asset_id=upload.provider_asset_id
    ${
      lessonId
        ? `JOIN academy_lessons lesson ON lesson.episode_id=upload.lesson_id
      AND lesson.course_id=course.programme_id AND lesson.organization_id=course.organization_id
      AND lesson.lesson_type='video' AND lesson.status='published' AND lesson.video_asset_id=asset.id
    JOIN episodes episode ON episode.id=lesson.episode_id AND episode.organization_id=lesson.organization_id
      AND episode.programme_id=lesson.course_id AND episode.status='published'
    JOIN content_revisions revision ON revision.id=episode.published_revision_id
      AND revision.organization_id=episode.organization_id AND revision.subject_type='episode'
      AND revision.subject_id=episode.id AND revision.status='approved'`
        : ""
    }
    WHERE course.organization_id='org_tngo' AND course.programme_id=? AND course.status='published'
      AND ((? IS NULL AND upload.purpose='trailer' AND course.trailer_asset_id=asset.id)
        OR (? IS NOT NULL AND upload.purpose='lesson' AND upload.lesson_id=? AND EXISTS (
          SELECT 1 FROM academy_lessons lesson WHERE lesson.episode_id=upload.lesson_id AND lesson.course_id=course.programme_id
            AND lesson.status='published' AND lesson.video_asset_id=asset.id))) LIMIT 1
  `,
    )
    .bind(courseId, lessonId, lessonId, lessonId)
    .first<{ providerAssetId: string; assetId: string; publishedRevisionId: string | null }>();
  if (!media) return apiError("ACADEMY_VIDEO_UNAVAILABLE", "This video is not available.", 404);
  try {
    const playback = await issueRecordedVideoPlayback({
      provider: "cloudflare_stream",
      assetId: media.assetId,
      providerAssetId: media.providerAssetId,
      accessPolicy: "signed_required",
    });
    const mediaRevision = media.publishedRevisionId
      ? await academyLessonMediaRevision({
          ...media,
          publishedRevisionId: media.publishedRevisionId,
        })
      : undefined;
    return Response.json(
      { ...playback, ...(mediaRevision ? { mediaRevision } : {}) },
      { headers: { "cache-control": "private, no-store", "referrer-policy": "no-referrer" } },
    );
  } catch (error) {
    if (!(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError")))
      logError("academy.video.playback", error, { status: 503 });
    return apiError("ACADEMY_VIDEO_UNAVAILABLE", "This video is temporarily unavailable.", 503);
  }
}
