import { odooLearnerLibrary } from "./odoo/learning";
import { getD1 } from "../../db";
import { academyEnrollmentAccessPredicate } from "./academy-access";
import { stripeTestConfigurationStatus } from "./stripe-academy";
import {
  getOdooPublishedCourse,
  listOdooPublishedCourses,
  odooTestCopyConfigured,
} from "./academy-odoo";

export type PublishedAcademyCourse = {
  id: string;
  slug: string;
  title: string;
  shortDescription: string;
  description: string;
  level: string;
  accessModel: "free" | "paid";
  priceMinor: number | null;
  currency: string | null;
  estimatedDurationMinutes: number | null;
  lessonCount: number;
  instructorName: string | null;
  instructorPath?: string | null;
  academyChannelName: string;
  academyChannelSlug: string;
  coverUrl: string | null;
  testCheckoutAvailable: boolean;
};

export type PublishedAcademyCourseDetail = PublishedAcademyCourse & {
  faq?: Array<{ question: string; answer: string }>;
  reviews?: Array<{ id: string; rating: number; feedback: string; author: string }>;
  outcomes: string[];
  audience: string;
  prerequisites: string;
  essentials: string;
  recommendedTools: string;
  hasTrailer: boolean;
  modules: Array<{
    id: string;
    title: string;
    summary: string;
    position: number;
    lessons: Array<{
      id: string;
      slug: string;
      title: string;
      description: string;
      lessonType: string;
      durationMs: number | null;
      previewAvailable: boolean;
      isIntro?: boolean;
      requiresSignIn?: boolean;
      position: number;
    }>;
  }>;
};

export type OpenAcademyOpportunity = {
  id: string;
  title: string;
  description: string;
  opportunityType: string;
  placementKey: string;
  status: string;
};

export type LearnerAcademyCourse = PublishedAcademyCourse & {
  enrollmentId: string;
  enrollmentStatus: string;
  progressPercent: number;
  enrolledAt: string;
};

type CourseRow = Omit<PublishedAcademyCourse, "coverUrl" | "lessonCount" | "priceMinor" | "estimatedDurationMinutes" | "testCheckoutAvailable"> & {
  priceMinor: number | null;
  durationSeconds: number | null;
  lessonCount: number;
  testCheckoutActive: number | boolean;
  paywallEnabled: number | boolean;
  coverAssetId?: string | null;
};

// Owner defaults: technical fixtures never become public course inventory.
const isRealAcademyCourse = (row: { title: string }) =>
  Boolean(row.title.trim()) && !/\b(test|demo|example|sample|fixture)\b/i.test(row.title);

function safeStringArray(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 20);
  } catch {
    return [];
  }
}

function publicCourse(row: CourseRow): PublishedAcademyCourse {
  const stripeTest = stripeTestConfigurationStatus();
  return {
    ...row,
    accessModel: row.accessModel === "paid" && !row.paywallEnabled ? "free" : row.accessModel,
    priceMinor: row.accessModel === "paid" && !row.paywallEnabled ? 0 : row.priceMinor == null ? null : Number(row.priceMinor),
    estimatedDurationMinutes:
      row.durationSeconds == null || Number(row.durationSeconds) <= 0
        ? null
        : Math.ceil(Number(row.durationSeconds) / 60),
    lessonCount: Number(row.lessonCount),
    coverUrl: row.coverAssetId ? `/api/academy/covers/${encodeURIComponent(row.slug)}` : null,
    testCheckoutAvailable:
      row.accessModel === "paid" &&
      Boolean(row.paywallEnabled) &&
      Boolean(row.testCheckoutActive) &&
      stripeTest.checkoutConfigured,
  };
}

const publishedCourseSelect = `
  SELECT course.programme_id AS id, programme.slug, programme.title, course.cover_asset_id AS coverAssetId,
         course.short_description AS shortDescription,
         course.description,
         course.level, course.access_model AS accessModel, course.paywall_enabled AS paywallEnabled,
         course.price_minor AS priceMinor, course.currency,
         course.duration_seconds AS durationSeconds,
         instructor_profile.display_name AS instructorName,
         CASE WHEN EXISTS (SELECT 1 FROM channel_studio_workspaces w WHERE w.channel_id=instructor_channel.id AND w.organization_id=instructor_channel.organization_id AND w.status='active') THEN '/instructors/' || instructor_channel.slug ELSE NULL END AS instructorPath,
         academy_channel.name AS academyChannelName,
         academy_channel.slug AS academyChannelSlug,
         CASE WHEN EXISTS (
           SELECT 1 FROM academy_course_commerce commerce
           WHERE commerce.organization_id = course.organization_id
             AND commerce.course_id = course.programme_id
             AND commerce.provider = 'stripe'
             AND commerce.mode = 'test'
             AND commerce.status = 'active'
             AND commerce.activated_at IS NOT NULL
             AND commerce.suspended_at IS NULL
             AND commerce.price_minor = course.price_minor
             AND commerce.currency = course.currency
             AND commerce.automatic_activation = 0
         ) THEN 1 ELSE 0 END AS testCheckoutActive,
         COUNT(DISTINCT lesson.episode_id) AS lessonCount
  FROM academy_courses course
  JOIN programmes programme
    ON programme.id = course.programme_id
   AND programme.organization_id = course.organization_id
   AND programme.rights_confirmed = 1
  JOIN channels academy_channel
    ON academy_channel.id = course.academy_channel_id
   AND academy_channel.organization_id = course.organization_id
  JOIN channels instructor_channel
    ON instructor_channel.id = course.instructor_channel_id
   AND instructor_channel.organization_id = course.organization_id
   AND instructor_channel.channel_type = 'instructor'
   AND instructor_channel.verification_status = 'verified'
   AND instructor_channel.publishing_status = 'active'
  JOIN academy_instructor_profiles instructor_profile
    ON instructor_profile.channel_id = course.instructor_channel_id
   AND instructor_profile.organization_id = course.organization_id
   AND instructor_profile.verification_status = 'verified'
   AND instructor_profile.status = 'active'
  LEFT JOIN academy_lessons lesson
    ON lesson.course_id = course.programme_id
   AND lesson.organization_id = course.organization_id
   AND lesson.status = 'published'
  WHERE course.organization_id = 'org_tngo'
    AND course.status = 'published'
    AND programme.status = 'published'
    AND course.published_at IS NOT NULL
    AND course.automatic_publish = 0
    AND course.automatic_syndication = 0
`;

// Reuse the catalogue's publication/rights/instructor gates, without its UI limit.
export async function listPublishedAcademyCourseSlugs() {
  const result = await getD1()
    .prepare(`SELECT slug, title FROM (${publishedCourseSelect}
      GROUP BY course.programme_id, programme.slug) ORDER BY slug`)
    .all<{ slug: string; title: string }>();
  return result.results.filter(isRealAcademyCourse).map(({ slug }) => ({ slug }));
}

export async function listPublishedAcademyCourses(channelSlug?: string) {
  if (odooTestCopyConfigured()) {
    try {
      return await listOdooPublishedCourses(channelSlug);
    } catch {
      /* fall through to D1 only when the test copy is unreachable */
    }
  }
  const channelFilter = channelSlug ? " AND academy_channel.slug = ?" : "";
  const result = await getD1()
    .prepare(`${publishedCourseSelect}${channelFilter}
      GROUP BY course.programme_id, programme.slug, programme.title,
               course.short_description, course.description, course.level,
               course.access_model, course.price_minor, course.currency,
               course.duration_seconds, instructor_profile.display_name,
               academy_channel.name, academy_channel.slug
      ORDER BY course.published_at DESC, programme.title ASC
      LIMIT 60`)
    .bind(...(channelSlug ? [channelSlug] : []))
    .all<CourseRow>();
  return result.results.filter(isRealAcademyCourse).map(publicCourse);
}

/** Same publication, rights and commerce gates as the catalogue; fixed instructor scope. */
export async function listPublishedAcademyCoursesByInstructor(instructorSlug: string) {
  const result = await getD1().prepare(`
    ${publishedCourseSelect} AND instructor_channel.slug = ?
      AND EXISTS (SELECT 1 FROM channel_studio_workspaces workspace
        WHERE workspace.channel_id=instructor_channel.id
          AND workspace.organization_id=instructor_channel.organization_id AND workspace.status='active')
    GROUP BY course.programme_id, programme.slug
    ORDER BY course.published_at DESC, programme.title ASC
    LIMIT 60
  `).bind(instructorSlug).all<CourseRow>();
  return result.results.filter(isRealAcademyCourse).map(publicCourse);
}

export async function getPublishedAcademyCourse(
  slug: string,
  lookup: "slug" | "id" = "slug",
): Promise<PublishedAcademyCourseDetail | null> {
  if (odooTestCopyConfigured()) {
    try {
      const fromOdoo = await getOdooPublishedCourse(slug, lookup);
      if (fromOdoo) return fromOdoo;
    } catch {
      /* fall through */
    }
  }
  const row = await getD1()
    .prepare(`${publishedCourseSelect} AND ${lookup === "id" ? "course.programme_id" : "programme.slug"} = ?
      GROUP BY course.programme_id, programme.slug, programme.title,
               course.short_description, course.description, course.level,
               course.access_model, course.price_minor, course.currency,
               course.duration_seconds, instructor_profile.display_name,
               academy_channel.name, academy_channel.slug
      LIMIT 1`)
    .bind(slug)
    .first<CourseRow & { outcomesJson?: string; audience?: string; prerequisites?: string }>();
  if (!row || !isRealAcademyCourse(row)) return null;

  const courseMeta = await getD1()
    .prepare(`
      SELECT outcomes_json AS outcomesJson, audience, prerequisites, essentials, recommended_tools AS recommendedTools, trailer_asset_id AS trailerAssetId
      FROM academy_courses
      WHERE organization_id = 'org_tngo' AND programme_id = ? AND status = 'published'
      LIMIT 1
    `)
    .bind(row.id)
    .first<{ outcomesJson: string; audience: string; prerequisites: string; essentials: string; recommendedTools: string; trailerAssetId: string | null }>();

  const lessonRows = await getD1()
    .prepare(`
      SELECT module.id AS moduleId, module.title AS moduleTitle,
             module.description AS moduleSummary, module.sort_order AS modulePosition,
             lesson.episode_id AS lessonId, episode.slug AS lessonSlug,
             episode.title AS lessonTitle, lesson.description AS lessonDescription,
             lesson.lesson_type AS lessonType, lesson.duration_seconds AS durationSeconds,
             lesson.preview_available AS previewAvailable,
             lesson.sort_order AS lessonPosition
      FROM academy_modules module
      LEFT JOIN academy_lessons lesson
        ON lesson.module_id = module.id
       AND lesson.organization_id = module.organization_id
       AND lesson.status = 'published'
      LEFT JOIN episodes episode
        ON episode.id = lesson.episode_id
       AND episode.organization_id = lesson.organization_id
      WHERE module.organization_id = 'org_tngo' AND module.course_id = ?
        AND module.status = 'published'
      ORDER BY module.sort_order ASC, lesson.sort_order ASC
    `)
    .bind(row.id)
    .all<{
      moduleId: string;
      moduleTitle: string;
      moduleSummary: string;
      modulePosition: number;
      lessonId: string | null;
      lessonSlug: string | null;
      lessonTitle: string | null;
      lessonDescription: string | null;
      lessonType: string | null;
      durationSeconds: number | null;
      previewAvailable: number | boolean | null;
      lessonPosition: number | null;
    }>();

  const moduleMap = new Map<string, PublishedAcademyCourseDetail["modules"][number]>();
  for (const item of lessonRows.results) {
    let moduleRecord = moduleMap.get(item.moduleId);
    if (!moduleRecord) {
      moduleRecord = {
        id: item.moduleId,
        title: item.moduleTitle,
        summary: item.moduleSummary,
        position: Number(item.modulePosition),
        lessons: [],
      };
      moduleMap.set(item.moduleId, moduleRecord);
    }
    if (item.lessonId && item.lessonSlug && item.lessonTitle && item.lessonType) {
      moduleRecord.lessons.push({
        id: item.lessonId,
        slug: item.lessonSlug,
        title: item.lessonTitle,
        description: item.lessonDescription ?? "",
        lessonType: item.lessonType,
        durationMs: item.durationSeconds == null ? null : Number(item.durationSeconds) * 1000,
        previewAvailable: Boolean(item.previewAvailable),
        position: Number(item.lessonPosition ?? 0),
      });
    }
  }

  return {
    ...publicCourse(row),
    outcomes: safeStringArray(courseMeta?.outcomesJson ?? "[]"),
    audience: courseMeta?.audience ?? "",
    prerequisites: courseMeta?.prerequisites ?? "",
    essentials: courseMeta?.essentials ?? "",
    recommendedTools: courseMeta?.recommendedTools ?? "",
    hasTrailer: Boolean(courseMeta?.trailerAssetId),
    modules: [...moduleMap.values()],
  };
}

export async function listOpenAcademyOpportunities(channelSlug?: string) {
  const filter = channelSlug ? " AND channel.slug = ?" : "";
  const result = await getD1()
    .prepare(`
      SELECT opportunity.id, opportunity.title, opportunity.description,
             opportunity.opportunity_type AS opportunityType,
             opportunity.placement_key AS placementKey, opportunity.status
      FROM academy_marketing_opportunities opportunity
      LEFT JOIN channels channel
        ON channel.id = opportunity.academy_channel_id
       AND channel.organization_id = opportunity.organization_id
      WHERE opportunity.organization_id = 'org_tngo'
        AND opportunity.status = 'open'${filter}
      ORDER BY opportunity.created_at ASC, opportunity.title ASC
      LIMIT 20
    `)
    .bind(...(channelSlug ? [channelSlug] : []))
    .all<OpenAcademyOpportunity>();
  return result.results;
}

export async function getLearnerAcademyLibrary(accountUserId: string, email: string) {
  if (!accountUserId.trim()) return [];
  const normalizedEmail = email.trim().toLowerCase();
  if (odooTestCopyConfigured()) return odooLearnerLibrary(normalizedEmail);
  const result = await getD1()
    .prepare(`
      SELECT course.programme_id AS id, programme.slug, programme.title, course.cover_asset_id AS coverAssetId,
             course.short_description AS shortDescription,
             course.description, course.level, course.access_model AS accessModel, course.paywall_enabled AS paywallEnabled,
             course.price_minor AS priceMinor, course.currency,
             course.duration_seconds AS durationSeconds,
             instructor_profile.display_name AS instructorName,
         CASE WHEN EXISTS (SELECT 1 FROM channel_studio_workspaces w WHERE w.channel_id=instructor_channel.id AND w.organization_id=instructor_channel.organization_id AND w.status='active') THEN '/instructors/' || instructor_channel.slug ELSE NULL END AS instructorPath,
             academy_channel.name AS academyChannelName,
             academy_channel.slug AS academyChannelSlug,
             0 AS testCheckoutActive,
             enrollment.id AS enrollmentId, enrollment.status AS enrollmentStatus,
             COALESCE(ROUND(AVG(COALESCE(progress.progress_percent, 0))), 0)
               AS progressPercent,
             enrollment.enrolled_at AS enrolledAt,
             COUNT(DISTINCT lesson.episode_id) AS lessonCount
      FROM academy_enrollments enrollment
      JOIN academy_courses course
        ON course.programme_id = enrollment.course_id
       AND course.organization_id = enrollment.organization_id
       AND course.status = 'published'
      JOIN programmes programme
        ON programme.id = course.programme_id
       AND programme.organization_id = course.organization_id
       AND programme.status = 'published'
       AND programme.rights_confirmed = 1
      JOIN channels academy_channel
        ON academy_channel.id = course.academy_channel_id
       AND academy_channel.organization_id = course.organization_id
      JOIN channels instructor_channel
        ON instructor_channel.id = course.instructor_channel_id
       AND instructor_channel.organization_id = course.organization_id
       AND instructor_channel.channel_type = 'instructor'
       AND instructor_channel.verification_status = 'verified'
       AND instructor_channel.publishing_status = 'active'
      JOIN academy_instructor_profiles instructor_profile
        ON instructor_profile.channel_id = course.instructor_channel_id
       AND instructor_profile.organization_id = course.organization_id
       AND instructor_profile.verification_status = 'verified'
       AND instructor_profile.status = 'active'
      LEFT JOIN academy_lessons lesson
        ON lesson.course_id = course.programme_id
       AND lesson.organization_id = course.organization_id
       AND lesson.status = 'published'
      LEFT JOIN academy_lesson_progress progress
        ON progress.enrollment_id = enrollment.id
       AND progress.organization_id = enrollment.organization_id
       AND progress.lesson_episode_id = lesson.episode_id
      WHERE enrollment.organization_id = 'org_tngo'
        AND enrollment.account_user_id = ?
        AND enrollment.user_email = ?
        AND enrollment.status IN ('active', 'completed')
        AND course.published_at IS NOT NULL
        AND course.automatic_publish = 0
        AND course.automatic_syndication = 0
        AND ${academyEnrollmentAccessPredicate}
      GROUP BY course.programme_id, programme.slug, programme.title,
               course.short_description, course.description, course.level,
               course.access_model, course.price_minor, course.currency,
               course.duration_seconds, instructor_profile.display_name,
               academy_channel.name, academy_channel.slug,
               enrollment.id, enrollment.status,
               enrollment.enrolled_at
      ORDER BY enrollment.updated_at DESC
    `)
    .bind(accountUserId, normalizedEmail)
    .all<CourseRow & {
      enrollmentId: string;
      enrollmentStatus: string;
      progressPercent: number;
      enrolledAt: string;
    }>();
  return result.results.filter(isRealAcademyCourse).map((row) => ({
    ...publicCourse(row),
    enrollmentId: row.enrollmentId,
    enrollmentStatus: row.enrollmentStatus,
    progressPercent: Number(row.progressPercent),
    enrolledAt: row.enrolledAt,
  })) satisfies LearnerAcademyCourse[];
}
