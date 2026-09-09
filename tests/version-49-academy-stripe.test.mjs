import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHmac } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const migrationRoot = path.join(projectRoot, "drizzle");
const read = (relative) => readFile(path.join(projectRoot, relative), "utf8");

const stripeHelperSource = await read("lib/server/stripe-academy.ts");
const stripeWebhookSource = await read("app/api/webhooks/stripe-academy/route.ts");
const checkoutRouteSource = await read(
  "app/api/academy/courses/[courseId]/checkout/route.ts",
);
const checkoutStatusRouteSource = await read(
  "app/api/academy/checkout/[orderId]/route.ts",
);
const checkoutPageSource = await read("app/academy/checkout/[orderId]/page.tsx");
const checkoutStatusSource = await read("app/academy/checkout/[orderId]/status.tsx");
const migrationSource = await read("drizzle/0023_academy_stripe_test_commerce.sql");

const stripeTestEnv = {};
globalThis.__stripeAcademyTestEnv = stripeTestEnv;
const testableStripeHelper = stripeHelperSource.replace(
  'import { env } from "cloudflare:workers";',
  "const env = globalThis.__stripeAcademyTestEnv;",
);
const compiledStripeHelper = ts.transpileModule(testableStripeHelper, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
  fileName: "stripe-academy.ts",
}).outputText;
const stripe = await import(
  `data:text/javascript;base64,${Buffer.from(compiledStripeHelper).toString("base64")}`
);

function setStripeTestEnv(values = {}) {
  for (const key of Object.keys(stripeTestEnv)) delete stripeTestEnv[key];
  Object.assign(stripeTestEnv, values);
}

async function openMigratedDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrations = (await readdir(migrationRoot))
    .filter((name) => /^\d{4}_.+\.sql$/.test(name))
    .sort();
  assert.ok(migrations.includes("0023_academy_stripe_test_commerce.sql"));
  assert.ok(migrations.includes("0025_tngo_originals_broadcast_audit.sql"));
  for (const name of migrations) {
    const source = await readFile(path.join(migrationRoot, name), "utf8");
    const statements = source
      .split("--> statement-breakpoint")
      .map((statement) => statement.trim())
      .filter(Boolean);
    for (const [index, statement] of statements.entries()) {
      try {
        db.exec(statement);
      } catch (error) {
        throw new Error(`${name} statement ${index + 1} failed: ${error.message}`, {
          cause: error,
        });
      }
    }
  }
  return db;
}

function expectSqliteRejection(action, pattern) {
  assert.throws(action, (error) => {
    assert.match(String(error?.message ?? error), pattern);
    return true;
  });
}

function seedPublishedPaidCourseWithCommerce(db) {
  const owner = "owner@tngo.test";
  db.exec(`
    INSERT INTO organizations (id, slug, name, kind)
    VALUES ('org_tngo', 'tngo', 'TNGO', 'platform');
    INSERT INTO organization_memberships (id, organization_id, user_email, role, status)
    VALUES ('stripe_owner_membership', 'org_tngo', '${owner}', 'owner', 'active');
    INSERT INTO channels
      (id, organization_id, slug, name, channel_type, verification_status, publishing_status)
    VALUES
      ('stripe_academy_channel', 'org_tngo', 'academy', 'Academy',
       'academy', 'verified', 'active'),
      ('stripe_instructor_channel', 'org_tngo', 'stripe-instructor', 'Stripe Instructor',
       'instructor', 'verified', 'active');
    INSERT INTO channel_studio_workspaces
      (channel_id, organization_id, status, template_key, template_version,
       terms_version, created_by, updated_by)
    VALUES
      ('stripe_instructor_channel', 'org_tngo', 'active', 'standard_channel_v1', 1,
       'channel_media_terms_v1', '${owner}', '${owner}');
    INSERT INTO academy_instructor_profiles
      (channel_id, organization_id, display_name, created_by, updated_by)
    VALUES
      ('stripe_instructor_channel', 'org_tngo', 'Stripe Instructor', '${owner}', '${owner}');
    UPDATE academy_instructor_profiles
    SET verification_status = 'verified', verification_evidence_json = '{}',
        verification_evidence_sha256 = '${"1".repeat(64)}', verified_by = '${owner}',
        verified_at = CURRENT_TIMESTAMP, status = 'active', updated_by = '${owner}', version = 2
    WHERE channel_id = 'stripe_instructor_channel';
    INSERT INTO programmes
      (id, organization_id, channel_id, slug, title, classification, rights_confirmed, created_by)
    VALUES
      ('stripe_paid_course', 'org_tngo', 'stripe_academy_channel', 'stripe-paid-course',
       'Stripe Paid Course', 'education', 1, '${owner}');
    INSERT INTO academy_courses
      (programme_id, organization_id, academy_channel_id, instructor_channel_id,
       access_model, price_minor, currency, create_idempotency_key,
       create_request_sha256, created_by, updated_by)
    VALUES
      ('stripe_paid_course', 'org_tngo', 'stripe_academy_channel',
       'stripe_instructor_channel', 'paid', 2500, 'USD', 'stripe-course-create',
       '${"2".repeat(64)}', '${owner}', '${owner}');
    INSERT INTO academy_modules
      (id, organization_id, course_id, slug, title, sort_order,
       create_idempotency_key, create_request_sha256, created_by, updated_by)
    VALUES
      ('stripe_module', 'org_tngo', 'stripe_paid_course', 'module-one', 'Module one', 0,
       'stripe-module-create', '${"3".repeat(64)}', '${owner}', '${owner}');
    INSERT INTO episodes
      (id, organization_id, programme_id, slug, title, status, created_by)
    VALUES
      ('stripe_lesson', 'org_tngo', 'stripe_paid_course', 'lesson-one', 'Lesson one',
       'draft', '${owner}');
    INSERT INTO academy_lessons
      (episode_id, organization_id, course_id, module_id, lesson_type, status,
       sort_order, create_idempotency_key, create_request_sha256, created_by, updated_by)
    VALUES
      ('stripe_lesson', 'org_tngo', 'stripe_paid_course', 'stripe_module', 'article',
       'draft', 0, 'stripe-lesson-create', '${"4".repeat(64)}', '${owner}', '${owner}');
    UPDATE academy_lessons
    SET article_body = 'Reviewed paid lesson', status = 'ready', updated_by = '${owner}', version = 2
    WHERE episode_id = 'stripe_lesson';
    UPDATE academy_courses
    SET status = 'pending_review', review_snapshot_json = '{}',
        review_snapshot_sha256 = '${"5".repeat(64)}', submitted_by = '${owner}',
        submitted_at = CURRENT_TIMESTAMP, updated_by = '${owner}', version = 2
    WHERE programme_id = 'stripe_paid_course';
    UPDATE academy_courses
    SET status = 'approved', review_evidence_json = '{}',
        review_evidence_sha256 = '${"6".repeat(64)}', reviewed_by = '${owner}',
        reviewed_at = CURRENT_TIMESTAMP, updated_by = '${owner}', version = 3
    WHERE programme_id = 'stripe_paid_course';
    INSERT INTO content_revisions
      (id, organization_id, subject_type, subject_id, revision_number,
       snapshot_json, snapshot_sha256, status, created_by, submitted_at)
    VALUES
      ('stripe_lesson_revision', 'org_tngo', 'episode', 'stripe_lesson', 1,
       '{}', '${"7".repeat(64)}', 'approved', '${owner}', CURRENT_TIMESTAMP);
    UPDATE episodes
    SET status = 'published', published_revision_id = 'stripe_lesson_revision', version = 2
    WHERE id = 'stripe_lesson';
    UPDATE academy_lessons
    SET status = 'published', updated_by = '${owner}', version = 3
    WHERE episode_id = 'stripe_lesson';
    UPDATE academy_modules
    SET status = 'published', updated_by = '${owner}', version = 2
    WHERE id = 'stripe_module';
    INSERT INTO academy_course_commerce
      (course_id, organization_id, provider, mode, price_minor, currency, status,
       automatic_activation, activated_by, activated_at, created_by, updated_by)
    VALUES
      ('stripe_paid_course', 'org_tngo', 'stripe', 'test', 2500, 'USD', 'active',
       0, '${owner}', CURRENT_TIMESTAMP, '${owner}', '${owner}');
    UPDATE academy_courses
    SET status = 'published', publish_evidence_sha256 = '${"8".repeat(64)}',
        published_by = '${owner}', published_at = CURRENT_TIMESTAMP,
        updated_by = '${owner}', version = 4
    WHERE programme_id = 'stripe_paid_course';
    UPDATE programmes
    SET status = 'published', version = 2, updated_at = CURRENT_TIMESTAMP
    WHERE id = 'stripe_paid_course';
  `);
}

test("Stripe Academy accepts test credentials only and rejects live events", () => {
  setStripeTestEnv({
    STRIPE_TEST_CHECKOUT_ENABLED: "true",
    STRIPE_TEST_SECRET_KEY: "sk_test_academy_fixture",
    STRIPE_TEST_WEBHOOK_SECRET: "whsec_academy_fixture",
  });
  assert.deepEqual(stripe.stripeTestConfigurationStatus(), {
    enabled: true,
    apiKeyConfigured: true,
    webhookConfigured: true,
    checkoutConfigured: true,
  });
  assert.equal(stripe.requireStripeTestApiKey(), "sk_test_academy_fixture");

  setStripeTestEnv({
    STRIPE_TEST_CHECKOUT_ENABLED: "true",
    STRIPE_TEST_SECRET_KEY: "rk_test_restricted_fixture",
    STRIPE_TEST_WEBHOOK_SECRET: "whsec_academy_fixture",
  });
  assert.equal(stripe.stripeTestConfigurationStatus().checkoutConfigured, true);

  setStripeTestEnv({
    STRIPE_TEST_CHECKOUT_ENABLED: "true",
    STRIPE_TEST_SECRET_KEY: "sk_live_forbidden_fixture",
    STRIPE_TEST_WEBHOOK_SECRET: "whsec_academy_fixture",
  });
  assert.equal(stripe.stripeTestConfigurationStatus().apiKeyConfigured, false);
  assert.equal(stripe.stripeTestConfigurationStatus().checkoutConfigured, false);
  assert.throws(
    () => stripe.requireStripeTestApiKey(),
    (error) =>
      error instanceof stripe.StripeAcademyError &&
      error.code === "STRIPE_LIVE_KEY_FORBIDDEN" &&
      error.status === 503,
  );

  assert.match(stripeWebhookSource, /if \(value\.livemode === true\) return "live"/);
  assert.match(stripeWebhookSource, /STRIPE_LIVE_EVENT_FORBIDDEN/);
  assert.match(stripeWebhookSource, /session\.livemode === true/);
  assert.match(stripeWebhookSource, /refund\.livemode === true/);
  assert.match(stripeWebhookSource, /dispute\.livemode === true/);
});

test("Stripe signatures bind the exact raw body and expire after five minutes", async () => {
  const secret = "whsec_raw_body_fixture";
  const timestamp = 1_800_000_000;
  const rawBody = '{"id":"evt_fixture","object":"event","livemode":false}';
  const signature = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");
  setStripeTestEnv({ STRIPE_TEST_WEBHOOK_SECRET: secret });

  assert.equal(
    await stripe.verifyStripeTestWebhook(
      rawBody,
      `t=${timestamp},v1=${signature}`,
      timestamp + 300,
    ),
    true,
  );
  assert.equal(
    await stripe.verifyStripeTestWebhook(
      rawBody + " ",
      `t=${timestamp},v1=${signature}`,
      timestamp,
    ),
    false,
  );
  assert.equal(
    await stripe.verifyStripeTestWebhook(
      rawBody,
      `t=${timestamp},v1=${signature}`,
      timestamp + 301,
    ),
    false,
  );
  assert.match(stripeHelperSource, /STRIPE_WEBHOOK_TOLERANCE_SECONDS = 300/);
  assert.match(stripeHelperSource, /constantTimeEqual\(expected, signature\)/);
});

test("checkout price, currency, product and redirects are server authoritative", async (t) => {
  setStripeTestEnv({ STRIPE_TEST_SECRET_KEY: "sk_test_checkout_fixture" });
  const originalFetch = globalThis.fetch;
  const requests = [];
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), init });
    return new Response(
      JSON.stringify({
        id: "cs_test_checkoutfixture123",
        object: "checkout.session",
        livemode: false,
        url: "https://checkout.stripe.com/c/pay/test-fixture",
        status: "open",
        payment_status: "unpaid",
        payment_intent: null,
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };

  const session = await stripe.createStripeTestCheckoutSession({
    orderId: "academy_checkout_order_fixture",
    courseId: "course_fixture",
    courseSlug: "safe-handling",
    courseTitle: "Safe Handling",
    accountUserId: "account_fixture",
    email: "LEARNER@EXAMPLE.TEST",
    priceMinor: 2599,
    currency: "USD",
  });
  assert.equal(session.id, "cs_test_checkoutfixture123");
  assert.equal(requests.length, 1);
  const request = requests[0];
  assert.equal(request.url, "https://api.stripe.com/v1/checkout/sessions");
  assert.equal(request.init.method, "POST");
  const headers = new Headers(request.init.headers);
  assert.equal(
    headers.get("idempotency-key"),
    "tngo-academy-checkout:academy_checkout_order_fixture",
  );
  const body = new URLSearchParams(request.init.body);
  assert.equal(body.get("mode"), "payment");
  assert.equal(body.get("customer_email"), "learner@example.test");
  assert.equal(body.get("line_items[0][price_data][currency]"), "usd");
  assert.equal(body.get("line_items[0][price_data][unit_amount]"), "2599");
  assert.equal(body.get("line_items[0][price_data][product_data][name]"), "Safe Handling");
  assert.equal(body.get("line_items[0][quantity]"), "1");
  assert.equal(body.get("line_items[1][quantity]"), null);
  assert.equal(
    body.get("success_url"),
    "https://tngotv.com/academy/checkout/academy_checkout_order_fixture?session_id={CHECKOUT_SESSION_ID}",
  );
  assert.equal(
    body.get("cancel_url"),
    "https://tngotv.com/academy/courses/safe-handling",
  );
  assert.deepEqual(
    [...body.entries()].filter(([key]) => key.startsWith("metadata[")),
    [
      ["metadata[academy_order_id]", "academy_checkout_order_fixture"],
      ["metadata[academy_course_id]", "course_fixture"],
      ["metadata[academy_account_user_id]", "account_fixture"],
    ],
  );

  await assert.rejects(
    stripe.createStripeTestCheckoutSession({
      orderId: "academy_checkout_order_fixture_2",
      courseId: "course_fixture",
      courseSlug: "safe-handling",
      courseTitle: "Safe Handling",
      accountUserId: "account_fixture",
      email: "learner@example.test",
      priceMinor: 2599,
      currency: "ZAR",
    }),
    (error) =>
      error instanceof stripe.StripeAcademyError &&
      error.code === "STRIPE_TEST_CHECKOUT_INPUT_INVALID",
  );
  assert.equal(requests.length, 1, "invalid caller terms must never reach Stripe");

  assert.match(checkoutRouteSource, /if \(request\.body\)/);
  assert.match(checkoutRouteSource, /ACADEMY_CHECKOUT_BODY_NOT_ALLOWED/);
  assert.match(checkoutRouteSource, /course\.price_minor AS priceMinor/);
  assert.match(checkoutRouteSource, /course\.currency !== "USD"/);
  assert.match(checkoutRouteSource, /priceMinor,\s*currency: "USD"/);
  assert.doesNotMatch(checkoutRouteSource, /request\.json\(|input\.price|input\.currency/);
});

test("the Stripe return page polls account-scoped state and never grants access", () => {
  const returnSurface = [
    checkoutPageSource,
    checkoutStatusSource,
    checkoutStatusRouteSource,
    checkoutRouteSource,
  ].join("\n");

  assert.match(checkoutPageSource, /requireCustomerUser\(returnTo\)/);
  assert.match(checkoutStatusSource, /fetch\(`\/api\/academy\/checkout\/\$\{encodeURIComponent\(orderId\)\}`/);
  assert.match(checkoutStatusSource, /Reaching this page never grants access/);
  assert.match(checkoutStatusSource, /verified Stripe test webhook/);
  assert.match(checkoutStatusRouteSource, /export async function GET/);
  assert.match(checkoutStatusRouteSource, /orders\.account_user_id = \?/);
  assert.match(checkoutStatusRouteSource, /orders\.user_email = \?/);
  assert.doesNotMatch(
    returnSurface,
    /(?:INSERT INTO|UPDATE|DELETE FROM) academy_(?:entitlements|enrollments)/i,
  );
  assert.doesNotMatch(
    [checkoutPageSource, checkoutStatusSource, checkoutStatusRouteSource].join("\n"),
    /(?:INSERT INTO|UPDATE|DELETE FROM) academy_checkout_orders/i,
  );
  assert.match(stripeWebhookSource, /INSERT INTO academy_entitlements/);
});

test("the webhook verifies before parsing and applies each entitlement intent exactly once", () => {
  assert.match(
    stripeWebhookSource,
    /rawBody = await readCappedRawBody[\s\S]*?verifyStripeTestWebhook\(\s*rawBody,[\s\S]*?JSON\.parse\(rawBody\)[\s\S]*?sha256Hex\(rawBody\)/,
  );
  assert.doesNotMatch(stripeWebhookSource, /request\.json\(|request\.text\(/);
  assert.match(stripeWebhookSource, /MAXIMUM_WEBHOOK_BYTES = 256 \* 1024/);
  assert.match(stripeWebhookSource, /const existing = await loadPaymentEvent\(db, event\.id\)/);
  assert.match(stripeWebhookSource, /existing\.payloadSha256 !== payloadSha256/);
  assert.match(stripeWebhookSource, /STRIPE_EVENT_PAYLOAD_CONFLICT/);
  assert.match(stripeWebhookSource, /INSERT INTO academy_payment_events/);
  assert.match(stripeWebhookSource, /VALUES \(\?, \?, \?, 'stripe', 'test',[\s\S]*?, 0, 'received'/);
  assert.match(stripeWebhookSource, /retrieveStripeTestObject<CheckoutSession>/);
  assert.match(stripeWebhookSource, /Number\(session\.amount_total\) !== Number\(order\.priceMinor\)/);
  assert.match(stripeWebhookSource, /SET status = 'paid'/);
  assert.match(stripeWebhookSource, /INSERT INTO academy_entitlements/);
  assert.match(stripeWebhookSource, /'purchase', \?, 'active'/);
  assert.match(stripeWebhookSource, /INSERT INTO academy_enrollments/);
  assert.match(stripeWebhookSource, /runExactBatch\(/);
  assert.match(stripeWebhookSource, /paid_entitlement_granted/);
  assert.match(stripeWebhookSource, /SET status = 'revoked', revoked_by = \?/);
  assert.match(stripeWebhookSource, /full_refund_revoked/);
});

test("the commerce migration installs guarded test ledgers and idempotency markers", async () => {
  const db = await openMigratedDatabase();
  try {
    const tables = new Set(
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map((row) => row.name),
    );
    for (const table of [
      "academy_course_commerce",
      "academy_checkout_orders",
      "academy_payment_events",
    ]) {
      assert.ok(tables.has(table), `missing ${table}`);
      assert.ok(
        db.prepare(
          "SELECT count(*) AS count FROM sqlite_master WHERE type = 'trigger' AND tbl_name = ?",
        ).get(table).count >= 3,
        `${table} must have insert/lifecycle/delete guards`,
      );
    }

    const indexes = new Map(
      db.prepare(
        "SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'academy_checkout_orders'",
      ).all().map((row) => [row.name, row.sql]),
    );
    assert.match(
      indexes.get("academy_checkout_orders_user_idempotency_unique"),
      /UNIQUE INDEX[\s\S]*organization_id[\s\S]*account_user_id[\s\S]*create_idempotency_key/i,
    );
    assert.match(
      indexes.get("academy_checkout_orders_session_unique"),
      /UNIQUE INDEX[\s\S]*stripe_checkout_session_id/i,
    );
    assert.match(
      indexes.get("academy_checkout_orders_payment_intent_unique"),
      /UNIQUE INDEX[\s\S]*stripe_payment_intent_id/i,
    );
    assert.match(
      indexes.get("academy_checkout_orders_charge_unique"),
      /UNIQUE INDEX[\s\S]*stripe_charge_id/i,
    );
    const paymentEventColumns = db
      .prepare("PRAGMA table_info('academy_payment_events')")
      .all();
    assert.equal(paymentEventColumns.find((column) => column.name === "event_id")?.pk, 1);
    assert.ok(paymentEventColumns.some((column) => column.name === "payload_sha256"));

    const schemaBeforeReplay = db
      .prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name")
      .all();
    for (const statement of migrationSource
      .split("--> statement-breakpoint")
      .map((value) => value.trim())
      .filter(Boolean)) {
      db.exec(statement);
    }
    const schemaAfterReplay = db
      .prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name")
      .all();
    assert.deepEqual(schemaAfterReplay, schemaBeforeReplay, "migration 0023 must be replay-safe");
  } finally {
    db.close();
  }

  assert.match(migrationSource, /academy_course_commerce_manual_check[\s\S]*automatic_activation` = 0/);
  assert.match(migrationSource, /academy_payment_events_livemode_check[\s\S]*livemode` = 0/);
  assert.match(migrationSource, /academy_checkout_orders_hash_check/);
  assert.match(migrationSource, /academy_payment_events_hash_check/);
  assert.match(migrationSource, /academy_checkout_orders_no_delete/);
  assert.match(migrationSource, /academy_payment_events_no_delete/);
});

test("all paid learner paths share the exact entitlement and paid-order predicate", async () => {
  const [predicate, publicData, learnerView, progress] = await Promise.all([
    read("lib/server/academy-access.ts"),
    read("lib/server/academy-public.ts"),
    read("app/api/academy/learner/courses/[courseId]/route.ts"),
    read("app/api/academy/learner/courses/[courseId]/progress/route.ts"),
  ]);

  assert.match(predicate, /course\.access_model = 'free'[\s\S]*enrollment\.entitlement_id IS NULL/);
  assert.match(predicate, /course\.access_model = 'paid'/);
  assert.match(predicate, /entitlement\.status = 'active'/);
  assert.match(predicate, /orders\.status = 'paid'/);
  assert.match(predicate, /orders\.provider = 'stripe'/);
  assert.match(predicate, /orders\.mode = 'test'/);
  for (const [name, source] of [
    ["library", publicData],
    ["learner view", learnerView],
    ["progress", progress],
  ]) {
    assert.match(source, /import \{ academyEnrollmentAccessPredicate \}/, `${name} import`);
    assert.match(source, /AND \$\{academyEnrollmentAccessPredicate\}/, `${name} query`);
  }
});

test("0023 guards the complete paid grant, duplicate, and refund revocation sequence", async () => {
  const db = await openMigratedDatabase();
  const learner = {
    accountUserId: "account_paid_learner",
    email: "paid-learner@example.test",
  };
  const insertCreatingOrder = ({ id, accountUserId, email, retryKey }) =>
    db.prepare(`
      INSERT INTO academy_checkout_orders
        (id, organization_id, course_id, account_user_id, user_email,
         provider, mode, price_minor, currency, status, create_idempotency_key,
         create_request_sha256, version, created_at, updated_at)
      VALUES (?, 'org_tngo', 'stripe_paid_course', ?, ?, 'stripe', 'test',
              2500, 'USD', 'creating', ?, ?, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    `).run(id, accountUserId, email, retryKey, "a".repeat(64));
  const openOrder = (id, sessionId) =>
    db.prepare(`
      UPDATE academy_checkout_orders
      SET stripe_checkout_session_id = ?, checkout_url = ?, status = 'open',
          updated_at = CURRENT_TIMESTAMP, version = 2
      WHERE id = ? AND status = 'creating' AND version = 1
    `).run(sessionId, `https://checkout.stripe.com/c/pay/${sessionId}`, id);
  const accessPredicateSource = await read("lib/server/academy-access.ts");
  const accessPredicateMatch = accessPredicateSource.match(
    /export const academyEnrollmentAccessPredicate = `([\s\S]*?)`;/,
  );
  assert.ok(accessPredicateMatch, "shared Academy access predicate must be readable");
  const hasSharedPaidAccess = () =>
    Number(db.prepare(`
      SELECT count(*) AS count
      FROM academy_enrollments enrollment
      JOIN academy_courses course
        ON course.programme_id = enrollment.course_id
       AND course.organization_id = enrollment.organization_id
      WHERE enrollment.id = 'stripe_enrollment_primary'
        AND ${accessPredicateMatch[1]}
    `).get().count);

  try {
    seedPublishedPaidCourseWithCommerce(db);
    assert.deepEqual(
      { ...db.prepare(`
        SELECT course.status AS courseStatus, course.access_model AS accessModel,
               course.price_minor AS priceMinor, course.currency,
               commerce.status AS commerceStatus, commerce.provider, commerce.mode,
               commerce.automatic_activation AS automaticActivation
        FROM academy_courses course
        JOIN academy_course_commerce commerce ON commerce.course_id = course.programme_id
        WHERE course.programme_id = 'stripe_paid_course'
      `).get() },
      {
        courseStatus: "published",
        accessModel: "paid",
        priceMinor: 2500,
        currency: "USD",
        commerceStatus: "active",
        provider: "stripe",
        mode: "test",
        automaticActivation: 0,
      },
    );

    insertCreatingOrder({
      id: "stripe_order_primary",
      accountUserId: learner.accountUserId,
      email: learner.email,
      retryKey: "paid-checkout-retry-key",
    });
    assert.equal(
      db.prepare("SELECT status FROM academy_checkout_orders WHERE id = 'stripe_order_primary'").get().status,
      "creating",
    );
    openOrder("stripe_order_primary", "cs_test_paidsequence123");
    assert.deepEqual(
      { ...db.prepare(`
        SELECT status, version, stripe_checkout_session_id AS sessionId
        FROM academy_checkout_orders WHERE id = 'stripe_order_primary'
      `).get() },
      { status: "open", version: 2, sessionId: "cs_test_paidsequence123" },
    );

    expectSqliteRejection(
      () => insertCreatingOrder({
        id: "stripe_order_retry_duplicate",
        accountUserId: learner.accountUserId,
        email: learner.email,
        retryKey: "paid-checkout-retry-key",
      }),
      /UNIQUE constraint failed: academy_checkout_orders/,
    );

    db.prepare(`
      INSERT INTO academy_payment_events
        (event_id, organization_id, checkout_order_id, provider, mode,
         event_type, object_id, payload_sha256, livemode, status,
         received_at, version)
      VALUES ('evt_test_paidsequence123', 'org_tngo', 'stripe_order_primary',
              'stripe', 'test', 'checkout.session.completed',
              'cs_test_paidsequence123', ?, 0, 'received', CURRENT_TIMESTAMP, 1)
    `).run("b".repeat(64));
    assert.equal(
      db.prepare("SELECT status FROM academy_payment_events WHERE event_id = 'evt_test_paidsequence123'").get().status,
      "received",
    );
    expectSqliteRejection(
      () => db.prepare(`
        INSERT INTO academy_payment_events
          (event_id, organization_id, checkout_order_id, provider, mode,
           event_type, object_id, payload_sha256, livemode, status,
           received_at, version)
        VALUES ('evt_test_paidsequence123', 'org_tngo', 'stripe_order_primary',
                'stripe', 'test', 'checkout.session.completed',
                'cs_test_paidsequence123', ?, 0, 'received', CURRENT_TIMESTAMP, 1)
      `).run("b".repeat(64)),
      /UNIQUE constraint failed: academy_payment_events.event_id/,
    );

    db.exec(`
      UPDATE academy_checkout_orders
      SET status = 'paid', stripe_payment_intent_id = 'pi_test_paidsequence123',
          paid_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP, version = 3
      WHERE id = 'stripe_order_primary' AND status = 'open' AND version = 2;
      INSERT INTO academy_entitlements
        (id, organization_id, course_id, account_user_id, user_email,
         grant_type, source_reference, status, starts_at, granted_by,
         version, created_at, updated_at)
      VALUES
        ('stripe_entitlement_primary', 'org_tngo', 'stripe_paid_course',
         'account_paid_learner', 'paid-learner@example.test', 'purchase',
         'academy_checkout:stripe_order_primary', 'active', CURRENT_TIMESTAMP,
         'stripe:test', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
      INSERT INTO academy_enrollments
        (id, organization_id, course_id, entitlement_id, account_user_id,
         user_email, status, enrolled_at, created_by, updated_by, version,
         created_at, updated_at)
      VALUES
        ('stripe_enrollment_primary', 'org_tngo', 'stripe_paid_course',
         'stripe_entitlement_primary', 'account_paid_learner',
         'paid-learner@example.test', 'active', CURRENT_TIMESTAMP,
         'paid-learner@example.test', 'paid-learner@example.test', 1,
         CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
    `);
    assert.equal(hasSharedPaidAccess(), 1);
    assert.deepEqual(
      { ...db.prepare(`
        SELECT orders.status AS orderStatus, entitlement.status AS entitlementStatus,
               enrollment.status AS enrollmentStatus
        FROM academy_checkout_orders orders
        JOIN academy_entitlements entitlement
          ON entitlement.source_reference = ('academy_checkout:' || orders.id)
        JOIN academy_enrollments enrollment ON enrollment.entitlement_id = entitlement.id
        WHERE orders.id = 'stripe_order_primary'
      `).get() },
      { orderStatus: "paid", entitlementStatus: "active", enrollmentStatus: "active" },
    );
    db.exec(`
      UPDATE academy_payment_events
      SET status = 'applied', outcome_code = 'paid_entitlement_granted',
          processed_at = CURRENT_TIMESTAMP, version = 2
      WHERE event_id = 'evt_test_paidsequence123' AND status = 'received' AND version = 1;
    `);

    insertCreatingOrder({
      id: "stripe_order_other_learner",
      accountUserId: "account_other_learner",
      email: "other-learner@example.test",
      retryKey: "other-paid-checkout-key",
    });
    openOrder("stripe_order_other_learner", "cs_test_othersequence123");
    db.prepare(`
      INSERT INTO academy_payment_events
        (event_id, organization_id, checkout_order_id, provider, mode,
         event_type, object_id, payload_sha256, livemode, status,
         received_at, version)
      VALUES ('evt_test_othersequence123', 'org_tngo', 'stripe_order_other_learner',
              'stripe', 'test', 'checkout.session.completed',
              'cs_test_othersequence123', ?, 0, 'received', CURRENT_TIMESTAMP, 1)
    `).run("d".repeat(64));
    expectSqliteRejection(
      () => db.exec(`
        UPDATE academy_checkout_orders
        SET status = 'paid', stripe_payment_intent_id = 'pi_test_paidsequence123',
            paid_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP, version = 3
        WHERE id = 'stripe_order_other_learner' AND status = 'open' AND version = 2;
      `),
      /UNIQUE constraint failed: academy_checkout_orders.stripe_payment_intent_id/,
    );
    assert.deepEqual(
      { ...db.prepare(`
        SELECT status, stripe_payment_intent_id AS paymentIntentId, version
        FROM academy_checkout_orders WHERE id = 'stripe_order_other_learner'
      `).get() },
      { status: "open", paymentIntentId: null, version: 2 },
    );

    expectSqliteRejection(
      () => db.exec(`
        UPDATE academy_entitlements
        SET status = 'revoked', revoked_by = 'stripe:test',
            revoked_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP, version = 2
        WHERE id = 'stripe_entitlement_primary' AND status = 'active' AND version = 1;
      `),
      /invalid academy entitlement tenant, identity, actor, version, or lifecycle mutation/,
    );
    db.prepare(`
      INSERT INTO academy_payment_events
        (event_id, organization_id, checkout_order_id, provider, mode,
         event_type, object_id, payload_sha256, livemode, status,
         received_at, version)
      VALUES ('evt_test_refundsequence123', 'org_tngo', 'stripe_order_primary',
              'stripe', 'test', 'refund.updated', 're_test_refundsequence123',
              ?, 0, 'received', CURRENT_TIMESTAMP, 1)
    `).run("c".repeat(64));
    db.exec(`
      UPDATE academy_checkout_orders
      SET status = 'refunded', refunded_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP, version = 4
      WHERE id = 'stripe_order_primary' AND status = 'paid' AND version = 3;
      UPDATE academy_entitlements
      SET status = 'revoked', revoked_by = 'stripe:test',
          revoked_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP, version = 2
      WHERE id = 'stripe_entitlement_primary' AND status = 'active' AND version = 1;
      UPDATE academy_payment_events
      SET status = 'applied', outcome_code = 'full_refund_revoked',
          processed_at = CURRENT_TIMESTAMP, version = 2
      WHERE event_id = 'evt_test_refundsequence123' AND status = 'received' AND version = 1;
    `);
    assert.equal(hasSharedPaidAccess(), 0);
    assert.deepEqual(
      { ...db.prepare(`
        SELECT orders.status AS orderStatus, entitlement.status AS entitlementStatus,
               entitlement.revoked_by AS revokedBy, enrollment.status AS enrollmentStatus,
               event.status AS refundEventStatus
        FROM academy_checkout_orders orders
        JOIN academy_entitlements entitlement
          ON entitlement.source_reference = ('academy_checkout:' || orders.id)
        JOIN academy_enrollments enrollment ON enrollment.entitlement_id = entitlement.id
        JOIN academy_payment_events event ON event.checkout_order_id = orders.id
          AND event.event_id = 'evt_test_refundsequence123'
        WHERE orders.id = 'stripe_order_primary'
      `).get() },
      {
        orderStatus: "refunded",
        entitlementStatus: "revoked",
        revokedBy: "stripe:test",
        enrollmentStatus: "active",
        refundEventStatus: "applied",
      },
    );
  } finally {
    db.close();
  }
});

test("Course Studio labels checkout as exact USD test mode under owner control", async () => {
  const [studio, sessionRoute, commerceRoute] = await Promise.all([
    read("app/course-studio/course-studio.tsx"),
    read("app/api/academy-studio/session/route.ts"),
    read("app/api/academy-studio/courses/[courseId]/commerce/route.ts"),
  ]);

  assert.match(studio, /Currency<input name="currency" defaultValue="USD" pattern="USD"[\s\S]*?readOnly/);
  assert.match(studio, /STRIPE TEST CHECKOUT/);
  assert.match(studio, /Test mode only\./);
  assert.match(studio, /cannot make a real charge/);
  assert.match(studio, /exact USD course price/);
  assert.match(studio, /isOwner && selected\.accessModel === "paid"/);
  assert.match(studio, /Activate test checkout/);
  assert.match(sessionRoute, /paidPublicationEnabled: stripeTest\.checkoutConfigured/);
  assert.match(sessionRoute, /mode: "test"/);
  assert.match(commerceRoute, /requireAcademyOwner\(request, \{ sameOrigin: true \}\)/);
  assert.match(commerceRoute, /course\.currency !== "USD"/);
  assert.match(commerceRoute, /automaticActivation: false/);
  assert.match(commerceRoute, /mode: "test"/);
});
