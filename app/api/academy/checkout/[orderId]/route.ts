import { getAcademyCourseAccess } from "../../../../../lib/server/academy-course-access";
import { getD1 } from "../../../../../db";
import {
  academyLearnerError,
  academyLearnerId,
  requireAcademyLearner,
} from "../../../../../lib/server/academy-learner";
import { apiError } from "../../../../../lib/server/request";

type RouteContext = { params: Promise<{ orderId: string }> };

type CheckoutStatusRow = {
  id: string;
  status: string;
  courseId: string;
  courseTitle: string;
  courseSlug: string;
  hasAccess: number | boolean;
};

export async function GET(request: Request, context: RouteContext) {
  const auth = await requireAcademyLearner(request);
  if (auth.response) return auth.response;

  const { orderId: rawOrderId } = await context.params;
  const orderId = academyLearnerId(rawOrderId);
  if (!orderId) return checkoutNotFound();

  try {
    const order = await getD1()
      .prepare(`
        SELECT orders.id, orders.status, orders.course_id AS courseId,
               programme.title AS courseTitle, programme.slug AS courseSlug,
               CASE WHEN orders.status = 'paid'
                 AND orders.provider = 'stripe'
                 AND orders.mode = 'test'
                 AND EXISTS (
                 SELECT 1
                 FROM academy_entitlements entitlement
                 JOIN academy_enrollments enrollment
                   ON enrollment.entitlement_id = entitlement.id
                  AND enrollment.organization_id = entitlement.organization_id
                  AND enrollment.course_id = entitlement.course_id
                  AND enrollment.account_user_id = entitlement.account_user_id
                  AND enrollment.user_email = entitlement.user_email
                 WHERE entitlement.organization_id = orders.organization_id
                   AND entitlement.course_id = orders.course_id
                   AND entitlement.account_user_id = orders.account_user_id
                   AND entitlement.user_email = orders.user_email
                   AND entitlement.grant_type = 'purchase'
                   AND entitlement.granted_by = 'stripe:test'
                   AND entitlement.source_reference =
                     ('academy_checkout:' || orders.id)
                   AND entitlement.status = 'active'
                   AND datetime(entitlement.starts_at) <= CURRENT_TIMESTAMP
                   AND (entitlement.expires_at IS NULL
                     OR datetime(entitlement.expires_at) > CURRENT_TIMESTAMP)
                   AND enrollment.status IN ('active', 'completed')
               ) THEN 1 ELSE 0 END AS hasAccess
        FROM academy_checkout_orders orders
        JOIN programmes programme
          ON programme.id = orders.course_id
         AND programme.organization_id = orders.organization_id
        WHERE orders.id = ?
          AND orders.organization_id = 'org_tngo'
          AND orders.account_user_id = ?
          AND orders.user_email = ?
        LIMIT 1
      `)
      .bind(orderId, auth.principal.accountUserId, auth.principal.actor)
      .first<CheckoutStatusRow>();
    if (!order) return checkoutNotFound();

    const access = order.hasAccess
      ? await getAcademyCourseAccess(order.courseId, auth.principal.accountUserId, auth.principal.actor)
      : null;
    return Response.json(
      {
        order: {
          id: order.id,
          status: order.status,
        },
        course: {
          id: order.courseId,
          title: order.courseTitle,
          slug: order.courseSlug,
        },
        hasAccess: Boolean(access),
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    return academyLearnerError(reason);
  }
}

function checkoutNotFound() {
  return apiError(
    "ACADEMY_CHECKOUT_NOT_FOUND",
    "The checkout was not found.",
    404,
  );
}
