import { getCustomerContext } from "./customer-context";
import {
  BrandStudioInputError,
  readBoundedJson,
} from "./brand-studio";
import {
  apiError,
  actorEmail,
  actorUserId,
  requireSameOrigin,
} from "./request";

export {
  BrandStudioInputError as AcademyLearnerInputError,
  readBoundedJson as readAcademyLearnerJson,
};

export type AcademyLearnerPrincipal = {
  actor: string;
  accountUserId: string;
  organizationId: "org_tngo";
};

type AcademyLearnerOptions = { sameOrigin?: boolean };

type AcademyLearnerResult =
  | { principal: AcademyLearnerPrincipal; response: null }
  | { principal: null; response: Response };

export async function requireAcademyLearner(
  request: Request,
  options: AcademyLearnerOptions = {},
): Promise<AcademyLearnerResult> {
  if (options.sameOrigin) {
    const originError = requireSameOrigin(request);
    if (originError) return { principal: null, response: originError };
  }

  const context = getCustomerContext();
  const actor = context?.user?.email ?? (context?.clerkSessionPresent ? "" : actorEmail(request));
  const accountUserId = context?.user?.accountUserId ?? (context?.clerkSessionPresent ? "" : actorUserId(request));
  if (!actor) {
    return {
      principal: null,
      response: apiError(
        "ACADEMY_LEARNER_AUTHENTICATION_REQUIRED",
        "Sign in to use your TNGO Academy library.",
        401,
      ),
    };
  }
  if (actor.length > 320 || actor.indexOf("@") < 1 || !accountUserId) {
    return {
      principal: null,
      response: apiError(
        "ACADEMY_LEARNER_ACCOUNT_ID_REQUIRED",
        "A stable signed-in account is required for Academy access.",
        401,
      ),
    };
  }

  return {
    principal: { actor, accountUserId, organizationId: "org_tngo" },
    response: null,
  };
}

export function academyLearnerId(value: string) {
  const normalized = value.trim();
  return normalized.length > 0 && normalized.length <= 200
    ? normalized
    : null;
}

export function academyLearnerError(reason: unknown) {
  if (reason instanceof BrandStudioInputError) {
    return apiError(reason.code, reason.message, reason.status);
  }
  return apiError(
    "ACADEMY_LEARNER_REQUEST_FAILED",
    "TNGO Academy could not complete the learner request.",
    500,
  );
}

export function academyLearnerCourseNotFound() {
  return apiError(
    "ACADEMY_COURSE_NOT_FOUND",
    "The course was not found.",
    404,
  );
}
