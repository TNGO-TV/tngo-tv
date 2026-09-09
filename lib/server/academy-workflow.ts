import { getD1 } from "../../db";
import { sha256Hex } from "./crypto";

export type AcademyWorkflowSnapshot = {
  course: {
    id: string;
    slug: string;
    title: string;
    shortDescription: string;
    description: string;
    outcomes: string[];
    audience: string;
    prerequisites: string;
    essentials?: string;
    recommendedTools?: string;
    trailerAssetId?: string;
    coverAssetId?: string;
    level: string;
    accessModel: string;
    priceMinor: number;
    currency: string;
    durationSeconds: number;
    status: string;
    version: number;
    academyChannelId: string;
    instructorChannelId: string | null;
    instructorName: string | null;
    instructorApproved: boolean;
    rightsConfirmed: boolean;
  };
  modules: Array<{
    id: string;
    slug: string;
    title: string;
    description: string;
    sortOrder: number;
    status: string;
    lessons: Array<{
      id: string;
      slug: string;
      title: string;
      shortDescription: string;
      description: string;
      lessonType: string;
      articleBody: string | null;
      videoAssetId: string | null;
      durationSeconds: number;
      previewAvailable: boolean;
      status: string;
      sortOrder: number;
    }>;
  }>;
};

function parseOutcomes(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export async function academyWorkflowSnapshot(
  courseId: string,
  db: D1Database = getD1(),
): Promise<AcademyWorkflowSnapshot | null> {
  const course = await db.prepare(`
    SELECT course.programme_id AS id, programme.slug, programme.title,
           course.short_description AS shortDescription, course.description,
           course.outcomes_json AS outcomesJson, course.audience, course.prerequisites, course.essentials, course.recommended_tools AS recommendedTools, course.trailer_asset_id AS trailerAssetId, course.cover_asset_id AS coverAssetId,
           course.level, course.access_model AS accessModel,
           course.price_minor AS priceMinor, course.currency,
           course.duration_seconds AS durationSeconds, course.status, course.version,
           course.academy_channel_id AS academyChannelId,
           course.instructor_channel_id AS instructorChannelId,
           profile.display_name AS instructorName,
           CASE WHEN profile.verification_status = 'verified' AND profile.status = 'active'
                THEN 1 ELSE 0 END AS instructorApproved,
           programme.rights_confirmed AS rightsConfirmed
    FROM academy_courses course
    JOIN programmes programme
      ON programme.id = course.programme_id
     AND programme.organization_id = course.organization_id
    LEFT JOIN academy_instructor_profiles profile
      ON profile.channel_id = course.instructor_channel_id
     AND profile.organization_id = course.organization_id
    WHERE course.organization_id = 'org_tngo' AND course.programme_id = ?
    LIMIT 1
  `).bind(courseId).first<{
    id: string; slug: string; title: string; shortDescription: string; description: string;
    outcomesJson: string; audience: string; prerequisites: string; essentials: string; recommendedTools: string; trailerAssetId: string | null; coverAssetId: string | null; level: string;
    accessModel: string; priceMinor: number; currency: string; durationSeconds: number;
    status: string; version: number; academyChannelId: string; instructorChannelId: string | null;
    instructorName: string | null; instructorApproved: number | boolean; rightsConfirmed: number | boolean;
  }>();
  if (!course) return null;

  const rows = await db.prepare(`
    SELECT module.id AS moduleId, module.slug AS moduleSlug, module.title AS moduleTitle,
           module.description AS moduleDescription, module.sort_order AS moduleSortOrder,
           module.status AS moduleStatus, lesson.episode_id AS lessonId,
           episode.slug AS lessonSlug, episode.title AS lessonTitle,
           lesson.short_description AS lessonShortDescription,
           lesson.description AS lessonDescription, lesson.lesson_type AS lessonType,
           lesson.article_body AS articleBody, lesson.video_asset_id AS videoAssetId,
           lesson.duration_seconds AS lessonDurationSeconds,
           lesson.preview_available AS previewAvailable, lesson.status AS lessonStatus,
           lesson.sort_order AS lessonSortOrder
    FROM academy_modules module
    LEFT JOIN academy_lessons lesson
      ON lesson.module_id = module.id AND lesson.organization_id = module.organization_id
      AND lesson.status <> 'archived'
    LEFT JOIN episodes episode
      ON episode.id = lesson.episode_id AND episode.organization_id = lesson.organization_id
    WHERE module.organization_id = 'org_tngo' AND module.course_id = ?
      AND module.status <> 'archived'
    ORDER BY module.sort_order ASC, lesson.sort_order ASC
  `).bind(courseId).all<{
    moduleId: string; moduleSlug: string; moduleTitle: string; moduleDescription: string;
    moduleSortOrder: number; moduleStatus: string; lessonId: string | null;
    lessonSlug: string | null; lessonTitle: string | null; lessonShortDescription: string | null;
    lessonDescription: string | null; lessonType: string | null; articleBody: string | null;
    videoAssetId: string | null; lessonDurationSeconds: number | null;
    previewAvailable: number | boolean | null; lessonStatus: string | null; lessonSortOrder: number | null;
  }>();

  const moduleMap = new Map<string, AcademyWorkflowSnapshot["modules"][number]>();
  for (const row of rows.results) {
    let moduleRecord = moduleMap.get(row.moduleId);
    if (!moduleRecord) {
      moduleRecord = { id: row.moduleId, slug: row.moduleSlug, title: row.moduleTitle, description: row.moduleDescription, sortOrder: Number(row.moduleSortOrder), status: row.moduleStatus, lessons: [] };
      moduleMap.set(row.moduleId, moduleRecord);
    }
    if (row.lessonId && row.lessonSlug && row.lessonTitle && row.lessonType && row.lessonStatus) {
      moduleRecord.lessons.push({
        id: row.lessonId, slug: row.lessonSlug, title: row.lessonTitle,
        shortDescription: row.lessonShortDescription ?? "", description: row.lessonDescription ?? "",
        lessonType: row.lessonType, articleBody: row.articleBody, videoAssetId: row.videoAssetId,
        durationSeconds: Number(row.lessonDurationSeconds ?? 0), previewAvailable: Boolean(row.previewAvailable),
        status: row.lessonStatus, sortOrder: Number(row.lessonSortOrder ?? 0),
      });
    }
  }

  return {
    course: {
      id: course.id, slug: course.slug, title: course.title,
      shortDescription: course.shortDescription, description: course.description,
      outcomes: parseOutcomes(course.outcomesJson), audience: course.audience,
      prerequisites: course.prerequisites,
      ...(course.essentials ? { essentials: course.essentials } : {}),
      ...(course.coverAssetId ? { coverAssetId: course.coverAssetId } : {}),
      ...(course.trailerAssetId ? { trailerAssetId: course.trailerAssetId } : {}),
      ...(course.recommendedTools ? { recommendedTools: course.recommendedTools } : {}),
      level: course.level, accessModel: course.accessModel,
      priceMinor: Number(course.priceMinor), currency: course.currency,
      durationSeconds: Number(course.durationSeconds), status: course.status,
      version: Number(course.version), academyChannelId: course.academyChannelId,
      instructorChannelId: course.instructorChannelId, instructorName: course.instructorName,
      instructorApproved: Boolean(course.instructorApproved), rightsConfirmed: Boolean(course.rightsConfirmed),
    },
    modules: [...moduleMap.values()],
  };
}

export async function academySnapshotHash(snapshot: AcademyWorkflowSnapshot) {
  return sha256Hex(JSON.stringify(snapshot));
}

export function academyCourseReadiness(snapshot: AcademyWorkflowSnapshot) {
  const lessons = snapshot.modules.flatMap((module) => module.lessons);
  const issues: string[] = [];
  if (!snapshot.course.instructorChannelId || !snapshot.course.instructorApproved) issues.push("APPROVED_INSTRUCTOR_REQUIRED");
  if (snapshot.course.shortDescription.trim().length < 20 || snapshot.course.description.trim().length < 40) issues.push("COURSE_DESCRIPTION_REQUIRED");
  if (snapshot.course.outcomes.length === 0 || snapshot.course.audience.trim().length < 10) issues.push("LEARNING_OUTCOMES_REQUIRED");
  if (snapshot.modules.length === 0 || lessons.length === 0) issues.push("CURRICULUM_REQUIRED");
  if (lessons.some((lesson) => lesson.status !== "ready")) issues.push("LESSONS_NOT_READY");
  if (snapshot.course.accessModel === "paid" && snapshot.course.priceMinor <= 0) issues.push("PAID_PRICE_REQUIRED");
  return issues;
}
