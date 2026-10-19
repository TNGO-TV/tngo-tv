import { getD1 } from "../../../../../../db";
import { validAcademyIdempotencyKey } from "../../../../../../lib/domain/academy";
import {
  AcademyLearnerInputError,
  academyLearnerCourseNotFound,
  academyLearnerError,
  academyLearnerId,
  requireAcademyLearner,
} from "../../../../../../lib/server/academy-learner";
import { sha256Hex } from "../../../../../../lib/server/crypto";
import { apiError } from "../../../../../../lib/server/request";
import {
  StripeAcademyError,
  createStripeTestCheckoutSession,
  stripeTestConfigurationStatus,
} from "../../../../../../lib/server/stripe-academy";
import {
  odooTestCopyConfigured,
  parseOdooCourseId,
  startOdooPaidCheckout,
} from "../../../../../../lib/server/academy-odoo";
import { requestId } from "../../../../../../lib/server/request";

type RouteContext = { params: Promise<{ courseId: string }> };

type PaidCourseRow = {
  id: string;
  slug: string;
  title: string;
  priceMinor: number;
  currency: "USD";
  commerceVersion: number;
};

type CheckoutOrderRow = {
  id: string;
  courseId: string;
  accountUserId: string;
  userEmail: string;
  stripeCheckoutSessionId: string | null;
  stripePaymentIntentId: string | null;
  checkoutUrl: string | null;
  priceMinor: number;
  currency: "USD";
  status:
    | "creating"
    | "open"
    | "processing"
    | "paid"
    | "expired"
    | "failed"
    | "refunded"
    | "disputed";
  requestHash: string;
  version: number;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAcademyLearner(request, { sameOrigin: true });
  if (auth.response) return auth.response;

  const idempotencyKey = request.headers.get("idempotency-key")?.trim() ?? "";
  if (!validAcademyIdempotencyKey(idempotencyKey)) {
    return apiError(
      "ACADEMY_CHECKOUT_RETRY_KEY_REQUIRED",
      "A valid checkout retry key is required.",
    );
  }
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 0) {
    return apiError(
      "ACADEMY_CHECKOUT_BODY_NOT_ALLOWED",
      "Checkout details are selected from the published course.",
    );
  }

  const { courseId: rawCourseId } = await context.params;
  const courseId = academyLearnerId(rawCourseId);
  if (!courseId) return academyLearnerCourseNotFound();

  const odooChannelId = parseOdooCourseId(courseId);
  if (odooChannelId != null && odooTestCopyConfigured()) {
    try {
      const configuration = stripeTestConfigurationStatus();
      if (!configuration.checkoutConfigured) return checkoutUnavailable();
      const origin = new URL(request.url).origin;
      const started = await startOdooPaidCheckout({
        courseId,
        email: auth.principal.actor,
        accountUserId: auth.principal.accountUserId,
        origin,
      });
      return Response.json(
        {
          redirectUrl: started.redirectUrl,
          statusUrl: `/academy/checkout/${encodeURIComponent(started.orderId)}`,
          saleOrderId: started.saleOrderId,
        },
        { status: 201, headers: { "cache-control": "no-store", "x-request-id": requestId(request) } },
      );
    } catch (error) {
      if (error instanceof StripeAcademyError) {
        return academyLearnerError(
          new AcademyLearnerInputError(error.code, error.message, error.status),
        );
      }
      return academyLearnerError(
        new AcademyLearnerInputError(
          "ACADEMY_CHECKOUT_UNAVAILABLE",
          "Checkout is temporarily unavailable.",
          503,
        ),
      );
    }
  }

  try {
    const configuration = stripeTestConfigurationStatus();
    if (!configuration.checkoutConfigured) return checkoutUnavailable();

    const db = getD1();
    const course = await loadPaidCourse(db, courseId);
    if (!course) return academyLearnerCourseNotFound();

    const priceMinor = Number(course.priceMinor);
    const commerceVersion = Number(course.commerceVersion);
    if (
      !Number.isSafeInteger(priceMinor) ||
      priceMinor <= 0 ||
      course.currency !== "USD" ||
      !Number.isSafeInteger(commerceVersion) ||
      commerceVersion < 1
    ) {
      return checkoutUnavailable();
    }

    const requestHash = await sha256Hex(
      JSON.stringify({
        version: 1,
        organizationId: auth.principal.organizationId,
        courseId: course.id,
        courseSlug: course.slug,
        courseTitle: course.title,
        accountUserId: auth.principal.accountUserId,
        userEmail: auth.principal.actor,
        provider: "stripe",
        mode: "test",
        priceMinor,
        currency: "USD",
        commerceVersion,
      }),
    );

    let order = await loadOrderByRetryKey(
      db,
      auth.principal.accountUserId,
      idempotencyKey,
    );
    let replayed = Boolean(order);
    if (order) {
      assertOrderReplay(
        order,
        course.id,
        auth.principal.accountUserId,
        auth.principal.actor,
        priceMinor,
        requestHash,
      );
      if (
        ["creating", "open", "processing"].includes(order.status) &&
        await hasCurrentAccess(
          db,
          course.id,
          auth.principal.accountUserId,
          auth.principal.actor,
        )
      ) {
        throw checkoutAccessExists();
      }
      if (order.status !== "creating") {
        return checkoutOrderResponse(order, course, true);
      }
    } else {
      if (
        await hasCurrentAccess(
          db,
          course.id,
          auth.principal.accountUserId,
          auth.principal.actor,
        )
      ) {
        throw checkoutAccessExists();
      }

      const orderId = `academy_checkout_${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      const inserted = await db
        .prepare(`
          INSERT OR IGNORE INTO academy_checkout_orders
            (id, organization_id, course_id, account_user_id, user_email,
             provider, mode, stripe_checkout_session_id,
             stripe_payment_intent_id, stripe_charge_id, checkout_url,
             price_minor, currency, status, create_idempotency_key,
             create_request_sha256, failure_code, paid_at, refunded_at,
             disputed_at, version, created_at, updated_at)
          VALUES (?, 'org_tngo', ?, ?, ?, 'stripe', 'test', NULL, NULL, NULL,
                  NULL, ?, 'USD', 'creating', ?, ?, NULL, NULL, NULL, NULL,
                  1, ?, ?)
        `)
        .bind(
          orderId,
          course.id,
          auth.principal.accountUserId,
          auth.principal.actor,
          priceMinor,
          idempotencyKey,
          requestHash,
          now,
          now,
        )
        .run();

      replayed = Number(inserted.meta.changes ?? 0) === 0;
      order = await loadOrderByRetryKey(
        db,
        auth.principal.accountUserId,
        idempotencyKey,
      );
      if (!order) throw checkoutConflict();
      assertOrderReplay(
        order,
        course.id,
        auth.principal.accountUserId,
        auth.principal.actor,
        priceMinor,
        requestHash,
      );
      if (
        ["creating", "open", "processing"].includes(order.status) &&
        await hasCurrentAccess(
          db,
          course.id,
          auth.principal.accountUserId,
          auth.principal.actor,
        )
      ) {
        throw checkoutAccessExists();
      }
      if (order.status !== "creating") {
        return checkoutOrderResponse(order, course, true);
      }
    }

    const session = await createStripeTestCheckoutSession({
      orderId: order.id,
      courseId: course.id,
      courseSlug: course.slug,
      courseTitle: course.title,
      accountUserId: auth.principal.accountUserId,
      email: auth.principal.actor,
      priceMinor,
      currency: "USD",
    });
    assertOpenTestSession(session);

    const attachedAt = new Date().toISOString();
    await db
      .prepare(`
        UPDATE academy_checkout_orders
        SET stripe_checkout_session_id = ?, stripe_payment_intent_id = ?,
            checkout_url = ?, status = 'open', failure_code = NULL,
            updated_at = ?, version = version + 1
        WHERE id = ?
          AND organization_id = 'org_tngo'
          AND course_id = ?
          AND account_user_id = ?
          AND user_email = ?
          AND status = 'creating'
          AND version = ?
          AND (stripe_checkout_session_id IS NULL
            OR stripe_checkout_session_id = ?)
          AND (checkout_url IS NULL OR checkout_url = ?)
      `)
      .bind(
        session.id,
        session.payment_intent,
        session.url,
        attachedAt,
        order.id,
        course.id,
        auth.principal.accountUserId,
        auth.principal.actor,
        order.version,
        session.id,
        session.url,
      )
      .run();

    const saved = await loadOrderById(
      db,
      order.id,
      auth.principal.accountUserId,
      auth.principal.actor,
    );
    if (
      !saved ||
      saved.status !== "open" ||
      saved.stripeCheckoutSessionId !== session.id ||
      saved.checkoutUrl !== session.url ||
      saved.currency !== "USD" ||
      Number(saved.priceMinor) !== priceMinor
    ) {
      throw checkoutConflict();
    }

    return checkoutOrderResponse(saved, course, replayed);
  } catch (reason) {
    if (reason instanceof StripeAcademyError) return checkoutUnavailable();
    if (isCheckoutScopeConflict(reason)) {
      return apiError(
        "ACADEMY_CHECKOUT_CONFLICT",
        "Checkout could not be opened for this account.",
        409,
      );
    }
    return academyLearnerError(reason);
  }
}

async function loadPaidCourse(db: D1Database, courseId: string) {
  return db
    .prepare(`
      SELECT course.programme_id AS id, programme.slug, programme.title,
             course.price_minor AS priceMinor, course.currency,
             commerce.version AS commerceVersion
      FROM academy_courses course
      JOIN programmes programme
        ON programme.id = course.programme_id
       AND programme.organization_id = course.organization_id
      JOIN academy_course_commerce commerce
        ON commerce.course_id = course.programme_id
       AND commerce.organization_id = course.organization_id
      JOIN channels instructor
        ON instructor.id = course.instructor_channel_id
       AND instructor.organization_id = course.organization_id
      JOIN academy_instructor_profiles profile
        ON profile.channel_id = instructor.id
       AND profile.organization_id = instructor.organization_id
      WHERE course.organization_id = 'org_tngo'
        AND course.programme_id = ?
        AND course.status = 'published'
        AND course.published_at IS NOT NULL
        AND course.access_model = 'paid'
        AND course.paywall_enabled = 1
        AND course.price_minor > 0
        AND course.currency = 'USD'
        AND course.automatic_publish = 0
        AND course.automatic_syndication = 0
        AND programme.status = 'published'
        AND programme.rights_confirmed = 1
        AND commerce.provider = 'stripe'
        AND commerce.mode = 'test'
        AND commerce.status = 'active'
        AND commerce.activated_at IS NOT NULL
        AND commerce.suspended_at IS NULL
        AND commerce.price_minor = course.price_minor
        AND commerce.currency = course.currency
        AND instructor.channel_type = 'instructor'
        AND instructor.verification_status = 'verified'
        AND instructor.publishing_status = 'active'
        AND profile.verification_status = 'verified'
        AND profile.status = 'active'
      LIMIT 1
    `)
    .bind(courseId)
    .first<PaidCourseRow>();
}

async function hasCurrentAccess(
  db: D1Database,
  courseId: string,
  accountUserId: string,
  email: string,
) {
  const access = await db
    .prepare(`
      SELECT id
      FROM academy_entitlements
      WHERE organization_id = 'org_tngo'
        AND course_id = ?
        AND status = 'active'
        AND datetime(starts_at) <= CURRENT_TIMESTAMP
        AND (expires_at IS NULL OR datetime(expires_at) > CURRENT_TIMESTAMP)
        AND account_user_id = ?
        AND user_email = ?
      LIMIT 1
    `)
    .bind(courseId, accountUserId, email)
    .first<{ id: string }>();
  return Boolean(access);
}

async function loadOrderByRetryKey(
  db: D1Database,
  accountUserId: string,
  idempotencyKey: string,
) {
  return db
    .prepare(`
      SELECT id, course_id AS courseId, account_user_id AS accountUserId,
             user_email AS userEmail,
             stripe_checkout_session_id AS stripeCheckoutSessionId,
             stripe_payment_intent_id AS stripePaymentIntentId,
             checkout_url AS checkoutUrl, price_minor AS priceMinor, currency,
             status, create_request_sha256 AS requestHash, version
      FROM academy_checkout_orders
      WHERE organization_id = 'org_tngo'
        AND account_user_id = ?
        AND create_idempotency_key = ?
      LIMIT 1
    `)
    .bind(accountUserId, idempotencyKey)
    .first<CheckoutOrderRow>();
}

async function loadOrderById(
  db: D1Database,
  orderId: string,
  accountUserId: string,
  email: string,
) {
  return db
    .prepare(`
      SELECT id, course_id AS courseId, account_user_id AS accountUserId,
             user_email AS userEmail,
             stripe_checkout_session_id AS stripeCheckoutSessionId,
             stripe_payment_intent_id AS stripePaymentIntentId,
             checkout_url AS checkoutUrl, price_minor AS priceMinor, currency,
             status, create_request_sha256 AS requestHash, version
      FROM academy_checkout_orders
      WHERE id = ?
        AND organization_id = 'org_tngo'
        AND account_user_id = ?
        AND user_email = ?
      LIMIT 1
    `)
    .bind(orderId, accountUserId, email)
    .first<CheckoutOrderRow>();
}

function assertOrderReplay(
  order: CheckoutOrderRow,
  courseId: string,
  accountUserId: string,
  email: string,
  priceMinor: number,
  requestHash: string,
) {
  if (
    order.courseId !== courseId ||
    order.accountUserId !== accountUserId ||
    order.userEmail !== email ||
    Number(order.priceMinor) !== priceMinor ||
    order.currency !== "USD" ||
    order.requestHash !== requestHash
  ) {
    throw new AcademyLearnerInputError(
      "ACADEMY_CHECKOUT_RETRY_CONFLICT",
      "That checkout retry key belongs to another request.",
      409,
    );
  }
}

function assertOpenTestSession(session: {
  id: string;
  url: string;
  status: string | null;
  payment_status: string | null;
  payment_intent: string | null;
}) {
  let url: URL;
  try {
    url = new URL(session.url);
  } catch {
    throw checkoutConflict();
  }
  if (
    !/^cs_test_[A-Za-z0-9_]{8,240}$/.test(session.id) ||
    url.protocol !== "https:" ||
    url.hostname !== "checkout.stripe.com" ||
    session.status !== "open" ||
    session.payment_status !== "unpaid" ||
    (session.payment_intent !== null &&
      !/^pi_[A-Za-z0-9_]{8,240}$/.test(session.payment_intent))
  ) {
    throw checkoutConflict();
  }
}

function checkoutOrderResponse(
  order: CheckoutOrderRow,
  course: PaidCourseRow,
  replayed: boolean,
) {
  if (order.status === "open" && !order.checkoutUrl) {
    return checkoutUnavailable();
  }
  return Response.json(
    {
      order: {
        id: order.id,
        courseId: order.courseId,
        status: order.status,
      },
      course: { slug: course.slug, title: course.title },
      checkout:
        order.status === "open" && order.checkoutUrl
          ? { url: order.checkoutUrl, mode: "test" as const }
          : null,
      redirectUrl:
        order.status === "open" && order.checkoutUrl
          ? order.checkoutUrl
          : null,
      statusUrl: `/academy/checkout/${encodeURIComponent(order.id)}`,
      replayed,
    },
    {
      status: replayed ? 200 : 201,
      headers: { "cache-control": "private, no-store" },
    },
  );
}

function checkoutUnavailable() {
  return apiError(
    "ACADEMY_CHECKOUT_UNAVAILABLE",
    "Checkout is temporarily unavailable.",
    503,
  );
}

function checkoutConflict() {
  return new AcademyLearnerInputError(
    "ACADEMY_CHECKOUT_CONFLICT",
    "Checkout could not be opened for this account.",
    409,
  );
}

function checkoutAccessExists() {
  return new AcademyLearnerInputError(
    "ACADEMY_CHECKOUT_ACCESS_EXISTS",
    "This account already has access to the course.",
    409,
  );
}

function isCheckoutScopeConflict(reason: unknown) {
  const message = String(reason).toLowerCase();
  return (
    message.includes("academy test checkout") ||
    message.includes("academy checkout") ||
    message.includes("unique constraint")
  );
}
