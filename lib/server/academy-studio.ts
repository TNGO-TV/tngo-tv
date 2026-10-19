import { ownerIdentityAllowed } from "./customer-context";
import { getD1 } from "../../db";
import {
  BrandStudioInputError,
  brandChannelAccessById,
  type BrandStudioChannel,
  type BrandStudioRole,
} from "./brand-studio";
import { apiError, actorEmail, actorUserId, requireSameOrigin } from "./request";

export {
  BrandStudioInputError as AcademyStudioInputError,
  readBoundedJson as readAcademyStudioJson,
} from "./brand-studio";

export type AcademyStudioRole = BrandStudioRole;
export type AcademyStudioChannel = BrandStudioChannel;

export type AcademyStudioPrincipal = {
  actor: string;
  accountUserId: string;
  organizationId: "org_tngo";
  isOwner: boolean;
  channels: AcademyStudioChannel[];
};

export type AcademyCourseScope = {
  programmeId: string;
  academyChannelId: string;
  instructorChannelId: string | null;
  status: string;
  version: number;
};

type AcademyStudioOptions = { sameOrigin?: boolean };

type AcademyStudioResult =
  | { principal: AcademyStudioPrincipal; response: null }
  | { principal: null; response: Response };

type AcademyCourseResult =
  | {
      principal: AcademyStudioPrincipal;
      course: AcademyCourseScope;
      channel: AcademyStudioChannel | null;
      response: null;
    }
  | { principal: null; course: null; channel: null; response: Response };

type AcademyOwnerResult =
  | {
      actor: string;
      accountUserId: string;
      organizationId: "org_tngo";
      principal: AcademyStudioPrincipal;
      response: null;
    }
  | {
      actor: null;
      accountUserId: null;
      organizationId: null;
      principal: null;
      response: Response;
    };

function normalizedIdentity(email: string, accountUserId: string) {
  const actor = email.trim().toLowerCase();
  const stableAccountUserId = accountUserId.trim();
  if (
    !actor ||
    actor.length > 320 ||
    !stableAccountUserId ||
    stableAccountUserId.length > 200
  ) {
    return null;
  }
  return { actor, accountUserId: stableAccountUserId };
}

export function academyChannelAccessById(
  principal: AcademyStudioPrincipal,
  channelId: string,
  minimumRole: AcademyStudioRole = "brand_viewer",
) {
  return brandChannelAccessById(principal, channelId, minimumRole);
}

export async function academyStudioAccessForIdentity(
  email: string,
  accountUserId: string,
): Promise<AcademyStudioPrincipal | null> {
  const identity = normalizedIdentity(email, accountUserId);
  if (!identity) return null;

  const db = getD1();
  const owner = ownerIdentityAllowed(identity.actor, identity.accountUserId) ? await db
    .prepare(`
      SELECT 1 AS allowed
      FROM organization_memberships
      WHERE organization_id = 'org_tngo'
        AND user_email = ?
        AND status = 'active'
        AND role IN ('owner', 'platform_owner')
      LIMIT 1
    `)
    .bind(identity.actor)
    .first<{ allowed: number }>() : null;

  let channels: AcademyStudioChannel[];
  if (owner) {
    const rows = await db
      .prepare(`
        SELECT c.id, c.slug, c.name, c.channel_type AS channelType,
               c.verification_status AS verificationStatus,
               c.publishing_status AS publishingStatus
        FROM channels c
        WHERE c.organization_id = 'org_tngo'
          AND (
            (
              c.channel_type = 'platform'
              AND c.slug IN ('academy', 'firearms-101', 'range-days', 'precision-rifle', 'reloading', 'tactical-training', 'range-day', 'competition-shooting', 'gunsmith', 'skills')
              AND c.publishing_status = 'active'
            )
            OR (
              c.channel_type = 'instructor'
              AND c.verification_status = 'verified'
              AND c.publishing_status = 'active'
            )
          )
        ORDER BY
          CASE c.slug WHEN 'academy' THEN 0 WHEN 'firearms-101' THEN 1 ELSE 2 END,
          c.name ASC
      `)
      .all<Omit<AcademyStudioChannel, "role">>();
    channels = rows.results.map((row) => ({ ...row, role: "owner" }));
  } else {
    const rows = await db
      .prepare(`
        SELECT c.id, c.slug, c.name, c.channel_type AS channelType,
               c.verification_status AS verificationStatus,
               c.publishing_status AS publishingStatus,
               cm.role
        FROM channel_memberships cm
        JOIN channels c
          ON c.id = cm.channel_id
         AND c.organization_id = cm.organization_id
        JOIN channel_studio_workspaces workspace
          ON workspace.channel_id = c.id
         AND workspace.organization_id = c.organization_id
         AND workspace.status = 'active'
        WHERE cm.organization_id = 'org_tngo'
          AND cm.user_email = ?
          AND cm.account_user_id = ?
          AND cm.status = 'active'
          AND cm.role IN ('brand_admin', 'brand_editor', 'brand_viewer')
          AND c.channel_type = 'instructor'
          AND c.verification_status = 'verified'
          AND c.publishing_status = 'active'
        ORDER BY c.name ASC
      `)
      .bind(identity.actor, identity.accountUserId)
      .all<AcademyStudioChannel>();
    channels = rows.results;
  }

  if (!owner && channels.length === 0) return null;

  return {
    actor: identity.actor,
    accountUserId: identity.accountUserId,
    organizationId: "org_tngo",
    isOwner: Boolean(owner),
    channels,
  };
}

export async function requireAcademyStudio(
  request: Request,
  options: AcademyStudioOptions = {},
): Promise<AcademyStudioResult> {
  if (options.sameOrigin) {
    const originError = requireSameOrigin(request);
    if (originError) return { principal: null, response: originError };
  }

  const actor = actorEmail(request);
  if (!actor) {
    return {
      principal: null,
      response: apiError(
        "ACADEMY_STUDIO_AUTHENTICATION_REQUIRED",
        "Sign in to open Course Studio.",
        401,
      ),
    };
  }

  const accountUserId = actorUserId(request);
  if (!accountUserId) {
    return {
      principal: null,
      response: apiError(
        "ACADEMY_STUDIO_ACCOUNT_ID_REQUIRED",
        "A stable signed-in account is required to open Course Studio.",
        401,
      ),
    };
  }

  const principal = await academyStudioAccessForIdentity(actor, accountUserId);
  if (!principal) {
    return {
      principal: null,
      response: apiError(
        "ACADEMY_STUDIO_ACCESS_REQUIRED",
        "This account has not been approved for a TNGO Academy workspace.",
        403,
      ),
    };
  }

  return { principal, response: null };
}

export async function requireAcademyCourse(
  request: Request,
  courseId: string,
  minimumRole: AcademyStudioRole = "brand_viewer",
  options: AcademyStudioOptions = {},
): Promise<AcademyCourseResult> {
  const auth = await requireAcademyStudio(request, options);
  if (auth.response) {
    return {
      principal: null,
      course: null,
      channel: null,
      response: auth.response,
    };
  }

  const normalizedCourseId = courseId.trim();
  if (!normalizedCourseId || normalizedCourseId.length > 200) {
    return {
      principal: null,
      course: null,
      channel: null,
      response: academyCourseNotFound(),
    };
  }

  const course = await getD1()
    .prepare(`
      SELECT programme_id AS programmeId,
             academy_channel_id AS academyChannelId,
             instructor_channel_id AS instructorChannelId,
             status,
             version
      FROM academy_courses
      WHERE organization_id = 'org_tngo' AND programme_id = ?
      LIMIT 1
    `)
    .bind(normalizedCourseId)
    .first<AcademyCourseScope>();

  if (!course) {
    return {
      principal: null,
      course: null,
      channel: null,
      response: academyCourseNotFound(),
    };
  }

  const scopedChannelId =
    course.instructorChannelId ?? course.academyChannelId;
  const channel =
    auth.principal.channels.find(
      (candidate) => candidate.id === scopedChannelId,
    ) ?? null;

  if (auth.principal.isOwner) {
    return { principal: auth.principal, course, channel, response: null };
  }

  if (!course.instructorChannelId || !channel) {
    return {
      principal: null,
      course: null,
      channel: null,
      response: academyCourseNotFound(),
    };
  }

  if (
    !academyChannelAccessById(
      auth.principal,
      course.instructorChannelId,
      minimumRole,
    )
  ) {
    return {
      principal: null,
      course: null,
      channel: null,
      response: apiError(
        "ACADEMY_STUDIO_ROLE_REQUIRED",
        "Your Course Studio role cannot perform this action.",
        403,
      ),
    };
  }

  return { principal: auth.principal, course, channel, response: null };
}

export async function requireAcademyOwner(
  request: Request,
  options: AcademyStudioOptions = {},
): Promise<AcademyOwnerResult> {
  const auth = await requireAcademyStudio(request, options);
  if (auth.response) {
    return {
      actor: null,
      accountUserId: null,
      organizationId: null,
      principal: null,
      response: auth.response,
    };
  }

  if (!auth.principal.isOwner) {
    return {
      actor: null,
      accountUserId: null,
      organizationId: null,
      principal: null,
      response: apiError(
        "ACADEMY_OWNER_REQUIRED",
        "A TNGO owner account is required for this Academy action.",
        403,
      ),
    };
  }

  return {
    actor: auth.principal.actor,
    accountUserId: auth.principal.accountUserId,
    organizationId: auth.principal.organizationId,
    principal: auth.principal,
    response: null,
  };
}

export function academyStudioError(reason: unknown) {
  if (reason instanceof BrandStudioInputError) {
    return apiError(reason.code, reason.message, reason.status);
  }
  return apiError(
    "ACADEMY_STUDIO_REQUEST_FAILED",
    "Course Studio could not complete the request.",
    500,
  );
}

function academyCourseNotFound() {
  return apiError("ACADEMY_COURSE_NOT_FOUND", "The course was not found.", 404);
}
