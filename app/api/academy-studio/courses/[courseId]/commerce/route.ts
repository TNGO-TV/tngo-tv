import { getD1 } from "../../../../../../db";
import {
  AcademyStudioInputError,
  academyStudioError,
  readAcademyStudioJson,
  requireAcademyOwner,
} from "../../../../../../lib/server/academy-studio";
import { sha256Hex } from "../../../../../../lib/server/crypto";
import {
  retrieveStripeTestObject,
  stripeTestConfigurationStatus,
} from "../../../../../../lib/server/stripe-academy";
import { requestId } from "../../../../../../lib/server/request";

type RouteContext = { params: Promise<{ courseId: string }> };

type CommerceInput = {
  action?: unknown;
  expectedCourseVersion?: unknown;
  expectedCommerceVersion?: unknown;
};

type CourseRow = {
  id: string;
  accessModel: string;
  priceMinor: number;
  currency: string;
  status: string;
  version: number;
};

type CommerceRow = {
  courseId: string;
  priceMinor: number;
  currency: string;
  status: "active" | "suspended";
  version: number;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAcademyOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;

  const { courseId } = await context.params;
  if (!courseId.trim() || courseId.length > 200) return courseNotFound();

  try {
    const input = await readAcademyStudioJson<CommerceInput>(request, 8 * 1024);
    const action = input.action === "activate" || input.action === "suspend"
      ? input.action
      : null;
    if (!action) {
      throw new AcademyStudioInputError(
        "ACADEMY_COMMERCE_ACTION_INVALID",
        "Choose whether to activate or suspend test checkout.",
      );
    }
    const expectedCourseVersion = Number(input.expectedCourseVersion);
    const expectedCommerceVersion = input.expectedCommerceVersion == null
      ? null
      : Number(input.expectedCommerceVersion);
    if (!Number.isSafeInteger(expectedCourseVersion) || expectedCourseVersion < 1) {
      throw commerceConflict();
    }
    if (
      expectedCommerceVersion !== null &&
      (!Number.isSafeInteger(expectedCommerceVersion) || expectedCommerceVersion < 1)
    ) {
      throw commerceConflict();
    }

    const db = getD1();
    const [course, commerce] = await Promise.all([
      db.prepare(`
        SELECT programme_id AS id, access_model AS accessModel,
               price_minor AS priceMinor, currency, status, version
        FROM academy_courses
        WHERE organization_id = 'org_tngo' AND programme_id = ?
        LIMIT 1
      `).bind(courseId).first<CourseRow>(),
      loadCommerce(db, courseId),
    ]);
    if (!course) return courseNotFound();
    if (Number(course.version) !== expectedCourseVersion) throw commerceConflict();
    if (
      course.accessModel !== "paid" ||
      !Number.isSafeInteger(Number(course.priceMinor)) ||
      Number(course.priceMinor) <= 0 ||
      course.currency !== "USD"
    ) {
      throw new AcademyStudioInputError(
        "ACADEMY_COMMERCE_TERMS_INVALID",
        "Test checkout can be activated only for a positively priced USD course.",
        409,
      );
    }
    if (action === "activate" && !["draft", "pending_review", "approved", "published"].includes(course.status)) {
      throw new AcademyStudioInputError(
        "ACADEMY_COMMERCE_COURSE_LOCKED",
        "Test checkout cannot be activated for this course state.",
        409,
      );
    }
    if (action === "suspend" && course.status === "archived") {
      throw new AcademyStudioInputError(
        "ACADEMY_COMMERCE_COURSE_LOCKED",
        "This archived course no longer accepts commerce changes.",
        409,
      );
    }
    if ((commerce?.version ?? null) !== expectedCommerceVersion) {
      throw commerceConflict();
    }

    if (action === "activate") {
      const configuration = stripeTestConfigurationStatus();
      if (!configuration.checkoutConfigured) {
        throw new AcademyStudioInputError(
          "STRIPE_TEST_NOT_CONFIGURED",
          "Stripe test checkout needs its test key, test webhook secret and test switch before activation.",
          409,
        );
      }
      await retrieveStripeTestObject<{ id?: unknown }>("/v1/account");
    } else if (!commerce || commerce.status !== "active") {
      throw commerceConflict();
    }

    const now = new Date().toISOString();
    const mutationId = `academy_commerce_${crypto.randomUUID()}`;
    const nextVersion = commerce ? Number(commerce.version) + 1 : 1;
    const payload = {
      action,
      courseId,
      provider: "stripe",
      mode: "test",
      priceMinor: Number(course.priceMinor),
      currency: "USD",
      automaticActivation: false,
      previousStatus: commerce?.status ?? null,
      version: nextVersion,
    };
    const payloadSha256 = await sha256Hex(JSON.stringify(payload));

    const mutation = commerce
      ? db.prepare(`
          UPDATE academy_course_commerce
          SET price_minor = ?, currency = 'USD', status = ?,
              activated_by = CASE WHEN ? = 'active' THEN ? ELSE activated_by END,
              activated_at = CASE WHEN ? = 'active' THEN ? ELSE activated_at END,
              suspended_by = CASE WHEN ? = 'suspended' THEN ? ELSE NULL END,
              suspended_at = CASE WHEN ? = 'suspended' THEN ? ELSE NULL END,
              updated_by = ?, updated_at = ?, last_mutation_id = ?,
              automatic_activation = 0, version = version + 1
          WHERE organization_id = 'org_tngo' AND course_id = ? AND version = ?
        `).bind(
          Number(course.priceMinor),
          action === "activate" ? "active" : "suspended",
          action === "activate" ? "active" : "suspended",
          auth.actor,
          action === "activate" ? "active" : "suspended",
          now,
          action === "activate" ? "active" : "suspended",
          auth.actor,
          action === "activate" ? "active" : "suspended",
          now,
          auth.actor,
          now,
          mutationId,
          courseId,
          commerce.version,
        )
      : db.prepare(`
          INSERT INTO academy_course_commerce
            (course_id, organization_id, provider, mode, price_minor, currency,
             status, automatic_activation, activated_by, activated_at,
             suspended_by, suspended_at, last_mutation_id, version,
             created_by, updated_by, created_at, updated_at)
          VALUES (?, 'org_tngo', 'stripe', 'test', ?, 'USD', 'active', 0,
                  ?, ?, NULL, NULL, ?, 1, ?, ?, ?, ?)
        `).bind(
          courseId,
          Number(course.priceMinor),
          auth.actor,
          now,
          mutationId,
          auth.actor,
          auth.actor,
          now,
          now,
        );

    const results = await db.batch([
      mutation,
      db.prepare(`
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        SELECT ?, 'org_tngo', ?, ?, 'academy_course_commerce', ?, ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM academy_course_commerce commerce
          WHERE commerce.organization_id = 'org_tngo'
            AND commerce.course_id = ?
            AND commerce.status = ?
            AND commerce.version = ?
            AND commerce.last_mutation_id = ?
            AND commerce.updated_by = ?
        )
      `).bind(
        `audit_${mutationId}`,
        auth.actor,
        action === "activate"
          ? "academy.commerce.test_checkout_activated"
          : "academy.commerce.test_checkout_suspended",
        courseId,
        requestId(request),
        JSON.stringify({ ...payload, payloadSha256 }),
        now,
        courseId,
        action === "activate" ? "active" : "suspended",
        nextVersion,
        mutationId,
        auth.actor,
      ),
    ]);
    if (results.some((result) => Number(result.meta.changes ?? 0) !== 1)) {
      throw commerceConflict();
    }

    return Response.json(
      {
        commerce: {
          courseId,
          provider: "stripe",
          mode: "test",
          status: action === "activate" ? "active" : "suspended",
          priceMinor: Number(course.priceMinor),
          currency: "USD",
          version: nextVersion,
          automaticActivation: false,
        },
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    return academyStudioError(reason);
  }
}

async function loadCommerce(db: D1Database, courseId: string) {
  return db.prepare(`
    SELECT course_id AS courseId, price_minor AS priceMinor, currency,
           status, version
    FROM academy_course_commerce
    WHERE organization_id = 'org_tngo' AND course_id = ?
    LIMIT 1
  `).bind(courseId).first<CommerceRow>();
}

function commerceConflict() {
  return new AcademyStudioInputError(
    "ACADEMY_COMMERCE_VERSION_CONFLICT",
    "The test checkout setting changed. Refresh Course Studio before trying again.",
    409,
  );
}

function courseNotFound() {
  return Response.json(
    { error: "ACADEMY_COURSE_NOT_FOUND", message: "The course was not found." },
    { status: 404, headers: { "cache-control": "private, no-store" } },
  );
}
