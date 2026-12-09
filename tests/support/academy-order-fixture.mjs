import { loadSplitRoute } from "./split-route-fixture.mjs";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import { load } from "../helpers/studios-fixture.mjs";
import { seedAcademyInstructor } from "./academy-commerce-fixture.mjs";

export { load };

/** Real migrated D1 and the real Stripe webhook route; only signature/provider reads are stubbed. */
export async function createNativeOrderFixture(t) {
  const raw = new DatabaseSync(":memory:");
  t.after(() => raw.close());
  raw.exec("PRAGMA foreign_keys = ON");
  const root = new URL("../../drizzle/", import.meta.url);
  for (const file of (await readdir(root)).filter((name) => /^\d{4}_.+\.sql$/.test(name)).sort()) {
    raw.exec(await readFile(new URL(file, root), "utf8"));
  }
  seedAcademyInstructor(raw);
  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      return { success: true, results: raw.prepare(this.sql).all(...this.args) };
    }
    async run() {
      return {
        success: true,
        meta: { changes: Number(raw.prepare(this.sql).run(...this.args).changes) },
      };
    }
  }
  const db = {
    prepare: (sql) => new Statement(sql),
    withSession: () => db,
    async batch(statements) {
      raw.exec("BEGIN IMMEDIATE");
      try {
        const result = [];
        for (const statement of statements) result.push(await statement.run());
        raw.exec("COMMIT");
        return result;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const cryptoHelpers = await load("lib/server/crypto.ts");
  const objects = new Map();
  const retrieveStripeTestObject = async (path) => {
    const object = objects.get(path.split("/").at(-1).split("?")[0]);
    assert.ok(object, "Unknown provider object");
    return structuredClone(object);
  };
  // The webhook first offers every event to the D1 Academy checkout handler (real module).
  const academyD1 = await load("lib/server/academy-d1.ts", {
    getD1: () => db,
    AcademyLearnerInputError: class AcademyLearnerInputError extends Error {},
  });
  const academyD1Checkout = await load("lib/server/academy-d1-checkout.ts", {
    ...cryptoHelpers,
    ...academyD1,
    env: {},
    getD1: () => db,
    requireStripeTestApiKey: () => "local-only",
    accountSiteOrigin: () => "https://tngo.tv",
    retrieveStripeTestObject,
  });
  const webhook = await loadSplitRoute(
    "app/api/webhooks/stripe-academy/route.ts",
    "lib/server/stripe-webhook",
    {
      ...cryptoHelpers,
      getD1: () => db,
      fulfilD1PaymentEvent: academyD1Checkout.fulfilD1PaymentEvent,
      processCreatorSubscriptionWebhook: async () => null,
      apiError: (code, message, status) => Response.json({ error: { code, message } }, { status }),
      requireStripeTestWebhookSecret: () => "local-only",
      verifyStripeTestWebhook: async () => true,
      retrieveStripeTestObject,
      StripeAcademyError: class StripeAcademyError extends Error {},
    },
  );
  return { raw, db, webhook, cryptoHelpers };
}
