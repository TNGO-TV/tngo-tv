import { transpileFixture } from "./support/fixture-logger.mjs";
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
const routeSource = await read("app/api/webhooks/stripe-academy/route.ts");
const modules = Object.fromEntries(
  await Promise.all(
    (await readdir(path.join(projectRoot, "lib/server/stripe-webhook")))
      .filter((name) => name.endsWith(".ts"))
      .map(async (name) => [name.slice(0, -3), await read("lib/server/stripe-webhook/" + name)]),
  ),
);
const stripeWebhookSource = [routeSource, ...Object.values(modules)].join("\n");
const migrationSource = await read("drizzle/0023_academy_stripe_test_commerce.sql");

const stripeTestEnv = {};
globalThis.__stripeAcademyTestEnv = stripeTestEnv;
const testableStripeHelper = stripeHelperSource
  .replace(
    'import { env } from "cloudflare:workers";',
    "const env = globalThis.__stripeAcademyTestEnv;",
  )
  .replace(
    'import { applyStripeAdaptivePricing } from "./commerce-currency";',
    'const applyStripeAdaptivePricing = (body) => { body.set("adaptive_pricing[enabled]", "false"); return body; };',
  )
  // The shared constant-time comparison is inlined from lib/server/crypto.ts as written.
  .replace(
    'import { constantTimeEqual } from "./crypto";',
    (await read("lib/server/crypto.ts"))
      .match(/export function constantTimeEqual[\s\S]*?\n}\n/)[0]
      .replace("export ", ""),
  );
const compiledStripeHelper = transpileFixture(testableStripeHelper, {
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

async function openMigratedDatabase(maximumPrefix = "9999") {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrations = (await readdir(migrationRoot))
    .filter((name) => /^\d{4}_.+\.sql$/.test(name))
    .sort();
  assert.ok(migrations.includes("0023_academy_stripe_test_commerce.sql"));
  assert.ok(migrations.includes("0025_tngo_originals_broadcast_audit.sql"));
  for (const name of migrations.filter((name) => name.slice(0, 4) <= maximumPrefix)) {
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

  assert.match(modules.signature, /if \(value\.livemode === true\) return "live"/);
  assert.match(modules.signature, /STRIPE_LIVE_EVENT_FORBIDDEN/);
  assert.match(modules["academy-orders"], /session\.livemode === true/);
  assert.match(modules.refunds, /refund\.livemode === true/);
  assert.match(modules.disputes, /dispute\.livemode === true/);
});

test("Stripe signatures bind the exact raw body and expire after five minutes", async () => {
  const secret = "whsec_raw_body_fixture";
  const timestamp = 1_800_000_000;
  const rawBody = '{"id":"evt_fixture","object":"event","livemode":false}';
  const signature = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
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

test("the webhook verifies before parsing and applies each entitlement intent exactly once", () => {
  assert.match(
    modules.signature + "\n" + routeSource,
    /rawBody = await readCappedRawBody[\s\S]*?verifyStripeTestWebhook\(\s*rawBody,[\s\S]*?JSON\.parse\(rawBody\)[\s\S]*?sha256Hex\(rawBody\)/,
  );
  assert.doesNotMatch(stripeWebhookSource, /request\.json\(|request\.text\(/);
  assert.match(modules.signature, /MAXIMUM_WEBHOOK_BYTES = 256 \* 1024/);
  assert.match(routeSource, /const existing = await loadPaymentEvent\(db, event\.id\)/);
  assert.match(modules.shared, /existing\.payloadSha256 !== payloadSha256/);
  assert.match(modules.shared, /STRIPE_EVENT_PAYLOAD_CONFLICT/);
  assert.match(modules.shared, /INSERT INTO academy_payment_events/);
  assert.match(modules.shared, /VALUES \(\?, \?, \?, 'stripe', 'test',[\s\S]*?, 0, 'received'/);
  assert.match(modules["academy-orders"], /retrieveStripeTestObject<CheckoutSession>/);
  assert.match(
    modules["academy-orders"],
    /Number\(session\.amount_total\) !== Number\(order\.priceMinor\)/,
  );
  assert.match(modules["academy-orders"], /SET status = 'paid'/);
  assert.match(modules["academy-orders"], /INSERT INTO academy_entitlements/);
  assert.match(modules["academy-orders"], /'purchase', \?, 'active'/);
  assert.match(modules["academy-orders"], /INSERT INTO academy_enrollments/);
  assert.match(modules["academy-orders"], /runExactBatch\(/);
  assert.match(modules["academy-orders"], /paid_entitlement_granted/);
  assert.match(modules.refunds, /SET status = 'revoked', revoked_by = \?/);
  assert.match(modules.refunds, /full_refund_revoked/);
});

test("the commerce migration installs guarded test ledgers and idempotency markers", async () => {
  const db = await openMigratedDatabase("0033");
  try {
    const tables = new Set(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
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
        db
          .prepare(
            "SELECT count(*) AS count FROM sqlite_master WHERE type = 'trigger' AND tbl_name = ?",
          )
          .get(table).count >= 3,
        `${table} must have insert/lifecycle/delete guards`,
      );
    }

    const indexes = new Map(
      db
        .prepare(
          "SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'academy_checkout_orders'",
        )
        .all()
        .map((row) => [row.name, row.sql]),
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
    const paymentEventColumns = db.prepare("PRAGMA table_info('academy_payment_events')").all();
    assert.equal(paymentEventColumns.find((column) => column.name === "event_id")?.pk, 1);
    assert.ok(paymentEventColumns.some((column) => column.name === "payload_sha256"));

    const schemaBeforeReplay = db
      .prepare(
        "SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name",
      )
      .all();
    for (const statement of migrationSource
      .split("--> statement-breakpoint")
      .map((value) => value.trim())
      .filter(Boolean)) {
      db.exec(statement);
    }
    const schemaAfterReplay = db
      .prepare(
        "SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name",
      )
      .all();
    assert.deepEqual(schemaAfterReplay, schemaBeforeReplay, "migration 0023 must be replay-safe");
  } finally {
    db.close();
  }

  assert.match(
    migrationSource,
    /academy_course_commerce_manual_check[\s\S]*automatic_activation` = 0/,
  );
  assert.match(migrationSource, /academy_payment_events_livemode_check[\s\S]*livemode` = 0/);
  assert.match(migrationSource, /academy_checkout_orders_hash_check/);
  assert.match(migrationSource, /academy_payment_events_hash_check/);
  assert.match(migrationSource, /academy_checkout_orders_no_delete/);
  assert.match(migrationSource, /academy_payment_events_no_delete/);
});
