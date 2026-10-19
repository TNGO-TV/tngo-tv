import { getAcademyCourseAccess } from "../../../../../lib/server/academy-course-access";
import { getD1 } from "../../../../../db";
import {
  academyLearnerError,
  academyLearnerId,
  requireAcademyLearner,
} from "../../../../../lib/server/academy-learner";
import { apiError } from "../../../../../lib/server/request";
import {
  completeOdooPaidCheckout,
  findOrCreatePartner,
  odooTestCopy,
  odooTestCopyConfigured,
  parseOdooCourseId,
} from "../../../../../lib/server/academy-odoo";
import { env } from "cloudflare:workers";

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

  const odooSaleMatch = /^odoo_so_(\d+)$/.exec(orderId);
  if (odooSaleMatch && odooTestCopyConfigured()) {
    try {
      const saleOrderId = Number(odooSaleMatch[1]);
      const sessionId = new URL(request.url).searchParams.get("session_id")?.trim() ?? "";
      let paymentIntentId: string | null = null;
      let paid = false;
      if (sessionId.startsWith("cs_test_")) {
        const key = env.STRIPE_TEST_SECRET_KEY?.trim() ?? "";
        if (key.startsWith("sk_test_")) {
          const response = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
            headers: { authorization: `Bearer ${key}` },
          });
          const session = (await response.json()) as {
            payment_status?: string;
            payment_intent?: string | null;
            metadata?: { academy_course_id?: string; odoo_sale_order_id?: string };
            client_reference_id?: string;
          };
          if (response.ok && session.payment_status === "paid" && session.client_reference_id === orderId) {
            paid = true;
            paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : null;
            const courseId = session.metadata?.academy_course_id ?? "";
            const channelId = parseOdooCourseId(courseId);
            if (channelId != null) {
              const partnerId = await findOrCreatePartner({
                email: auth.principal.actor,
                name: auth.principal.actor,
                clerkUserId: auth.principal.accountUserId,
              });
              const completed = await completeOdooPaidCheckout({
                saleOrderId,
                channelId,
                partnerId,
                stripePaymentIntentId: paymentIntentId,
                stripeSessionId: sessionId,
              });
              const channel = (await odooTestCopy<Array<{ id: number; name: string; website_url?: string }>>("slide.channel", "search_read", {
                domain: [["id", "=", channelId]],
                fields: ["id", "name", "website_url"],
                limit: 1,
              }))[0];
              const slug = channel?.website_url?.split("/").filter(Boolean).pop() ?? `course-${channelId}`;
              return Response.json({
                order: { id: orderId, status: "paid", saleOrderId, saleOrderState: completed.saleOrderState, paymentTransactionId: completed.paymentTransactionId },
                course: { id: `odoo_${channelId}`, title: channel?.name ?? "Course", slug },
                hasAccess: true,
                enrollmentId: `odoo_enroll_${completed.channelPartnerId}`,
              }, { headers: { "cache-control": "private, no-store" } });
            }
          }
        }
      }
      // Not yet paid — return pending status from Odoo order
      const orders = await odooTestCopy<Array<{ id: number; state: string; name: string }>>("sale.order", "search_read", {
        domain: [["id", "=", saleOrderId]],
        fields: ["id", "state", "name"],
        limit: 1,
      });
      if (!orders[0]) return checkoutNotFound();
      return Response.json({
        order: { id: orderId, status: paid ? "paid" : "open", saleOrderId, saleOrderState: orders[0].state },
        course: { id: "", title: orders[0].name, slug: "" },
        hasAccess: false,
      }, { headers: { "cache-control": "private, no-store" } });
    } catch (reason) {
      return academyLearnerError(reason);
    }
  }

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
