import { logError } from "../../../../lib/server/log";
import { getD1 } from "../../../../db";
import {
  academyStudioError,
  requireAcademyStudio,
  type AcademyStudioChannel,
  type AcademyStudioRole,
} from "../../../../lib/server/academy-studio";
import { stripeTestConfigurationStatus } from "../../../../lib/server/stripe-academy";

type AcademyChannelRow = {
  id: string;
  slug: string;
  name: string;
};

type InstructorRow = {
  channelId: string;
  name: string;
  slug: string;
  verificationStatus: string;
  publishingStatus: string;
  profileVerificationStatus: string | null;
  profileLifecycleStatus: string | null;
  displayName: string | null;
  headline: string | null;
  role: Exclude<AcademyStudioRole, "owner"> | null;
};

type CourseRow = {
  id: string;
  slug: string;
  title: string;
  shortDescription: string;
  description: string;
  outcomesJson: string;
  audience: string;
  prerequisites: string;
  essentials: string;
  recommendedTools: string;
  level: string;
  accessModel: string;
  paywallEnabled: number;
  priceMinor: number;
  currency: string;
  durationSeconds: number;
  status: string;
  rightsConfirmed: number;
  academyChannelId: string;
  academyChannelName: string;
  academyChannelSlug: string;
  instructorChannelId: string | null;
  instructorName: string | null;
  instructorVerificationStatus: string | null;
  instructorLifecycleStatus: string | null;
  moduleCount: number;
  lessonCount: number;
  readyLessonCount: number;
  version: number;
  submittedAt: string | null;
  reviewedAt: string | null;
  publishedAt: string | null;
  commerceStatus: string | null;
  commercePriceMinor: number | null;
  commerceCurrency: string | null;
  commerceVersion: number | null;
};

type ModuleRow = {
  id: string;
  courseId: string;
  slug: string;
  title: string;
  summary: string;
  position: number;
  version: number;
};

type LessonRow = {
  id: string;
  courseId: string;
  moduleId: string;
  slug: string;
  title: string;
  description: string;
  lessonType: string;
  articleBody: string | null;
  durationSeconds: number;
  previewAvailable: number;
  status: string;
  position: number;
  videoAssetId: string | null;
  version: number;
};

type OpportunityRow = {
  id: string;
  title: string;
  description: string;
  opportunityType: string;
  placementKey: string;
  status: string;
  academyChannelId: string;
  courseId: string | null;
  brandName: string | null;
  version: number;
};

const roleWeight: Record<AcademyStudioRole, number> = {
  brand_viewer: 1,
  brand_editor: 2,
  brand_admin: 3,
  owner: 4,
};

export async function GET(request: Request) {
  const auth = await requireAcademyStudio(request);
  if (auth.response) return auth.response;

  try {
    const db = getD1();
    const isOwner = auth.principal.isOwner;
    const actor = auth.principal.actor;
    const accountUserId = auth.principal.accountUserId;

    const instructorSql = isOwner
      ? `
          SELECT channel.id AS channelId, channel.name, channel.slug,
                 channel.verification_status AS verificationStatus,
                 channel.publishing_status AS publishingStatus,
                 profile.verification_status AS profileVerificationStatus,
                 profile.status AS profileLifecycleStatus,
                 profile.display_name AS displayName,
                 profile.headline,
                 NULL AS role
          FROM channels channel
          JOIN channel_studio_workspaces workspace
            ON workspace.channel_id = channel.id
           AND workspace.organization_id = channel.organization_id
           AND workspace.status = 'active'
          LEFT JOIN academy_instructor_profiles profile
            ON profile.channel_id = channel.id
           AND profile.organization_id = channel.organization_id
          WHERE channel.organization_id = 'org_tngo'
            AND channel.channel_type = 'instructor'
          ORDER BY channel.name ASC
        `
      : `
          SELECT channel.id AS channelId, channel.name, channel.slug,
                 channel.verification_status AS verificationStatus,
                 channel.publishing_status AS publishingStatus,
                 profile.verification_status AS profileVerificationStatus,
                 profile.status AS profileLifecycleStatus,
                 profile.display_name AS displayName,
                 profile.headline,
                 membership.role
          FROM channel_memberships membership
          JOIN channels channel
            ON channel.id = membership.channel_id
           AND channel.organization_id = membership.organization_id
          JOIN channel_studio_workspaces workspace
            ON workspace.channel_id = channel.id
           AND workspace.organization_id = channel.organization_id
           AND workspace.status = 'active'
          LEFT JOIN academy_instructor_profiles profile
            ON profile.channel_id = channel.id
           AND profile.organization_id = channel.organization_id
          WHERE membership.organization_id = 'org_tngo'
            AND membership.user_email = ?
            AND membership.account_user_id = ?
            AND membership.status = 'active'
            AND membership.role IN ('brand_admin', 'brand_editor', 'brand_viewer')
            AND channel.channel_type = 'instructor'
            AND channel.verification_status = 'verified'
            AND channel.publishing_status = 'active'
          ORDER BY channel.name ASC
        `;

    const instructorMembershipScope = (courseAlias: string) =>
      isOwner
        ? ""
        : `
            AND EXISTS (
              SELECT 1
              FROM channel_memberships scoped_membership
              JOIN channels scoped_channel
                ON scoped_channel.id = scoped_membership.channel_id
               AND scoped_channel.organization_id = scoped_membership.organization_id
              JOIN channel_studio_workspaces scoped_workspace
                ON scoped_workspace.channel_id = scoped_channel.id
               AND scoped_workspace.organization_id = scoped_channel.organization_id
               AND scoped_workspace.status = 'active'
              WHERE scoped_membership.organization_id = 'org_tngo'
                AND scoped_membership.user_email = ?
                AND scoped_membership.account_user_id = ?
                AND scoped_membership.status = 'active'
                AND scoped_membership.role IN ('brand_admin', 'brand_editor', 'brand_viewer')
                AND scoped_channel.channel_type = 'instructor'
                AND scoped_channel.verification_status = 'verified'
                AND scoped_channel.publishing_status = 'active'
                AND scoped_channel.id = ${courseAlias}.instructor_channel_id
            )
          `;

    const bindIdentityScope = (statement: D1PreparedStatement) =>
      isOwner ? statement : statement.bind(actor, accountUserId);

    const academyChannelsPromise = db
      .prepare(
        `
        SELECT id, slug, name
        FROM channels
        WHERE organization_id = 'org_tngo'
          AND channel_type = 'platform'
          AND slug IN ('firearms-101', 'skills-and-training', 'gunsmith', 'sport-shooting', 'advanced-skills')
          AND publishing_status = 'active'
        ORDER BY CASE slug WHEN 'academy' THEN 0 ELSE 1 END, name ASC
      `,
      )
      .all<AcademyChannelRow>();

    const instructorStatement = db.prepare(instructorSql);
    const instructorsPromise = (
      isOwner ? instructorStatement : instructorStatement.bind(actor, accountUserId)
    ).all<InstructorRow>();

    const coursesPromise = bindIdentityScope(
      db.prepare(`
        SELECT course.programme_id AS id,
               programme.slug,
               programme.title,
               course.short_description AS shortDescription,
               course.description,
               course.outcomes_json AS outcomesJson,
               course.audience,
               course.prerequisites, course.essentials, course.recommended_tools AS recommendedTools,
               course.level,
               course.access_model AS accessModel, course.paywall_enabled AS paywallEnabled,
               course.price_minor AS priceMinor,
               course.currency,
               course.duration_seconds AS durationSeconds,
               course.status,
               programme.rights_confirmed AS rightsConfirmed,
               course.academy_channel_id AS academyChannelId,
               academy_channel.name AS academyChannelName,
               academy_channel.slug AS academyChannelSlug,
               course.instructor_channel_id AS instructorChannelId,
               COALESCE(instructor_profile.display_name, instructor_channel.name)
                 AS instructorName,
               instructor_profile.verification_status
                 AS instructorVerificationStatus,
               instructor_profile.status AS instructorLifecycleStatus,
               (
                 SELECT COUNT(*)
                 FROM academy_modules module_count
                 WHERE module_count.organization_id = course.organization_id
                   AND module_count.course_id = course.programme_id
                   AND module_count.status <> 'archived'
               ) AS moduleCount,
               (
                 SELECT COUNT(*)
                 FROM academy_lessons lesson_count
                 WHERE lesson_count.organization_id = course.organization_id
                   AND lesson_count.course_id = course.programme_id
                   AND lesson_count.status <> 'archived'
               ) AS lessonCount,
               (
                 SELECT COUNT(*)
                 FROM academy_lessons ready_lesson
                 WHERE ready_lesson.organization_id = course.organization_id
                   AND ready_lesson.course_id = course.programme_id
                   AND ready_lesson.status IN ('ready', 'published')
               ) AS readyLessonCount,
               course.version,
               course.submitted_at AS submittedAt,
               course.reviewed_at AS reviewedAt,
               course.published_at AS publishedAt
               , commerce.status AS commerceStatus
               , commerce.price_minor AS commercePriceMinor
               , commerce.currency AS commerceCurrency
               , commerce.version AS commerceVersion
        FROM academy_courses course
        JOIN programmes programme
          ON programme.id = course.programme_id
         AND programme.organization_id = course.organization_id
         AND programme.channel_id = course.academy_channel_id
        JOIN channels academy_channel
          ON academy_channel.id = course.academy_channel_id
         AND academy_channel.organization_id = course.organization_id
        LEFT JOIN channels instructor_channel
          ON instructor_channel.id = course.instructor_channel_id
         AND instructor_channel.organization_id = course.organization_id
        LEFT JOIN academy_instructor_profiles instructor_profile
          ON instructor_profile.channel_id = course.instructor_channel_id
         AND instructor_profile.organization_id = course.organization_id
        LEFT JOIN academy_course_commerce commerce
          ON commerce.course_id = course.programme_id
         AND commerce.organization_id = course.organization_id
        WHERE course.organization_id = 'org_tngo'
          ${instructorMembershipScope("course")}
        ORDER BY course.updated_at DESC, programme.title ASC
      `),
    ).all<CourseRow>();

    const modulesPromise = bindIdentityScope(
      db.prepare(`
        SELECT module.id,
               module.course_id AS courseId,
               module.slug,
               module.title,
               module.description AS summary,
               module.sort_order AS position,
               module.version
        FROM academy_modules module
        JOIN academy_courses course
          ON course.programme_id = module.course_id
         AND course.organization_id = module.organization_id
        WHERE module.organization_id = 'org_tngo'
          AND module.status <> 'archived'
          ${instructorMembershipScope("course")}
        ORDER BY module.course_id ASC, module.sort_order ASC, module.id ASC
      `),
    ).all<ModuleRow>();

    const lessonsPromise = bindIdentityScope(
      db.prepare(`
        SELECT lesson.episode_id AS id,
               lesson.course_id AS courseId,
               lesson.module_id AS moduleId,
               episode.slug,
               episode.title,
               lesson.description,
               lesson.lesson_type AS lessonType,
               lesson.article_body AS articleBody,
               lesson.duration_seconds AS durationSeconds,
               lesson.preview_available AS previewAvailable,
               lesson.status,
               lesson.sort_order AS position,
               lesson.video_asset_id AS videoAssetId,
               lesson.version
        FROM academy_lessons lesson
        JOIN academy_courses course
          ON course.programme_id = lesson.course_id
         AND course.organization_id = lesson.organization_id
        JOIN episodes episode
          ON episode.id = lesson.episode_id
         AND episode.organization_id = lesson.organization_id
         AND episode.programme_id = lesson.course_id
        WHERE lesson.organization_id = 'org_tngo'
          AND lesson.status <> 'archived'
          ${instructorMembershipScope("course")}
        ORDER BY lesson.course_id ASC, lesson.module_id ASC,
                 lesson.sort_order ASC, lesson.episode_id ASC
      `),
    ).all<LessonRow>();

    const opportunitiesPromise = bindIdentityScope(
      db.prepare(`
        SELECT opportunity.id,
               opportunity.title,
               opportunity.description,
               opportunity.opportunity_type AS opportunityType,
               opportunity.placement_key AS placementKey,
               opportunity.status,
               opportunity.academy_channel_id AS academyChannelId,
               opportunity.course_id AS courseId,
               brand.name AS brandName,
               opportunity.version
        FROM academy_marketing_opportunities opportunity
        LEFT JOIN channels brand
          ON brand.id = opportunity.brand_channel_id
         AND brand.organization_id = opportunity.organization_id
        WHERE opportunity.organization_id = 'org_tngo'
          ${
            isOwner
              ? ""
              : `
                  AND opportunity.status = 'open'
                  AND (
                    opportunity.course_id IS NULL
                    OR EXISTS (
                      SELECT 1
                      FROM academy_courses course
                      WHERE course.programme_id = opportunity.course_id
                        AND course.organization_id = opportunity.organization_id
                        ${instructorMembershipScope("course")}
                    )
                  )
                `
          }
        ORDER BY opportunity.created_at DESC, opportunity.title ASC
      `),
    ).all<OpportunityRow>();

    const [
      academyChannelRows,
      instructorRows,
      courseRows,
      moduleRows,
      lessonRows,
      opportunityRows,
    ] = await Promise.all([
      academyChannelsPromise,
      instructorsPromise,
      coursesPromise,
      modulesPromise,
      lessonsPromise,
      opportunitiesPromise,
    ]);

    const role = highestRole(auth.principal.channels, isOwner);
    const instructors = instructorRows.results.map((row) => ({
      channelId: row.channelId,
      name: row.name,
      slug: row.slug,
      verificationStatus: row.verificationStatus,
      publishingStatus: row.publishingStatus,
      profileStatus: profileStatus(row.profileVerificationStatus, row.profileLifecycleStatus),
      displayName: row.displayName,
      headline: row.headline,
      role: isOwner ? ("owner" as const) : (row.role ?? "brand_viewer"),
    }));

    const courses = courseRows.results.map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      shortDescription: row.shortDescription,
      description: row.description,
      outcomes: parseOutcomes(row.outcomesJson),
      audience: row.audience,
      prerequisites: row.prerequisites,
      essentials: row.essentials,
      recommendedTools: row.recommendedTools,
      level: row.level,
      accessModel: row.accessModel === "paid" ? ("paid" as const) : ("free" as const),
      paywallEnabled: Boolean(row.paywallEnabled),
      priceMinor: row.accessModel === "paid" ? row.priceMinor : null,
      currency: row.accessModel === "paid" ? row.currency : null,
      estimatedDurationMinutes:
        row.durationSeconds > 0 ? Math.ceil(row.durationSeconds / 60) : null,
      status: row.status,
      rightsConfirmed: Boolean(row.rightsConfirmed),
      academyChannelId: row.academyChannelId,
      academyChannelName: row.academyChannelName,
      academyChannelSlug: row.academyChannelSlug,
      instructorChannelId: row.instructorChannelId,
      instructorName: row.instructorName,
      instructorProfileStatus: profileStatus(
        row.instructorVerificationStatus,
        row.instructorLifecycleStatus,
      ),
      role: courseRole(auth.principal.channels, row.instructorChannelId, isOwner),
      moduleCount: Number(row.moduleCount),
      lessonCount: Number(row.lessonCount),
      readyLessonCount: Number(row.readyLessonCount),
      version: row.version,
      submittedAt: row.submittedAt,
      approvedAt: row.reviewedAt,
      publishedAt: row.publishedAt,
      commerce: row.commerceStatus
        ? {
            status: row.commerceStatus === "active" ? ("active" as const) : ("suspended" as const),
            priceMinor: Number(row.commercePriceMinor),
            currency: row.commerceCurrency,
            version: Number(row.commerceVersion),
            mode: "test" as const,
          }
        : null,
    }));

    const modules = moduleRows.results.map((row) => ({
      id: row.id,
      courseId: row.courseId,
      slug: row.slug,
      title: row.title,
      summary: row.summary,
      position: row.position,
      version: row.version,
    }));

    const lessons = lessonRows.results.map((row) => ({
      id: row.id,
      courseId: row.courseId,
      moduleId: row.moduleId,
      slug: row.slug,
      title: row.title,
      description: row.description,
      lessonType: lessonType(row.lessonType),
      articleBody: row.articleBody ?? "",
      durationMs: row.durationSeconds > 0 ? row.durationSeconds * 1000 : null,
      previewAvailable: Boolean(row.previewAvailable),
      status:
        row.status === "ready" || row.status === "published"
          ? ("ready" as const)
          : ("draft" as const),
      position: row.position,
      videoAssetId: row.videoAssetId,
      version: row.version,
    }));

    const opportunities = opportunityRows.results.map((row) => ({
      id: row.id,
      title: row.title,
      description: row.description,
      opportunityType: row.opportunityType,
      placementKey: row.placementKey,
      status: row.status,
      academyChannelId: row.academyChannelId,
      courseId: row.courseId,
      brandName: row.brandName,
      version: row.version,
    }));

    const stripeTest = stripeTestConfigurationStatus();
    return Response.json(
      {
        actor,
        isOwner,
        role,
        academyChannels: academyChannelRows.results,
        instructors,
        courses,
        modules,
        lessons,
        opportunities,
        commerce: {
          providerConfigured: stripeTest.apiKeyConfigured,
          webhookConfigured: stripeTest.webhookConfigured,
          testCheckoutEnabled: stripeTest.enabled,
          paidPublicationEnabled: stripeTest.checkoutConfigured,
          mode: "test",
        },
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = academyStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("academy.session.get", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}

function highestRole(channels: AcademyStudioChannel[], isOwner: boolean): AcademyStudioRole {
  if (isOwner) return "owner";
  return channels.reduce<AcademyStudioRole>(
    (highest, channel) => (roleWeight[channel.role] > roleWeight[highest] ? channel.role : highest),
    "brand_viewer",
  );
}

function courseRole(
  channels: AcademyStudioChannel[],
  instructorChannelId: string | null,
  isOwner: boolean,
): AcademyStudioRole {
  if (isOwner) return "owner";
  return channels.find((channel) => channel.id === instructorChannelId)?.role ?? "brand_viewer";
}

function profileStatus(verificationStatus: string | null, lifecycleStatus: string | null) {
  if (verificationStatus === "verified" && lifecycleStatus === "active") {
    return "approved";
  }
  if (lifecycleStatus === "archived") return "archived";
  if (verificationStatus === "suspended" || lifecycleStatus === "suspended") {
    return "suspended";
  }
  return verificationStatus;
}

function parseOutcomes(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter(
          (outcome): outcome is string => typeof outcome === "string" && outcome.trim().length > 0,
        )
      : [];
  } catch {
    return [];
  }
}

function lessonType(value: string): "video" | "article" {
  return value === "article" ? "article" : "video";
}
