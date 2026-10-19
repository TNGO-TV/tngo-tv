/**
 * Contract: fields Academy reads exist on the test copy (fields_get).
 * Skips when ODOO_TEST_COPY_API_KEY is unset (CI without secrets).
 */
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const HOST = "tngo-tv-test-12102026.odoo.com";
const DB = "tngo-tv-test-12102026";
const UUID = "6321c716-9d7d-4ff7-beaa-c5753b20bdae";

const REQUIRED = {
  "slide.channel": ["id", "name", "enroll", "is_published", "tag_ids", "product_id", "user_id"],
  "slide.slide": ["id", "name", "channel_id", "is_category", "x_mux_playback_id", "x_mux_asset_id"],
  "res.partner": ["id", "name", "email", "company_id"],
  "crm.lead": ["id", "name", "team_id", "stage_id", "company_id"],
  "crm.stage": ["id", "name", "team_ids", "is_won", "fold"],
  "crm.team": ["id", "name", "company_id"],
  "sale.order": ["id", "name", "state", "partner_id", "company_id"],
};

async function odoo(model, method, body = {}) {
  const key = process.env.ODOO_TEST_COPY_API_KEY?.trim();
  if (!key) return null;
  const res = await fetch(`https://${HOST}/json/2/${model}/${method}`, {
    method: "POST",
    redirect: "manual",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      "x-odoo-database": DB,
    },
    body: JSON.stringify({
      context: { allowed_company_ids: [1], website_id: 1 },
      ...body,
    }),
  });
  if (res.status >= 300 && res.status < 400) throw new Error("redirect refused");
  const text = await res.text();
  if (!res.ok) throw new Error(`${model}.${method}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

test("schema OdooFields stays a superset of the contract required set", async () => {
  const schema = await readFile("lib/server/odoo/schema.ts", "utf8");
  for (const [model, fields] of Object.entries(REQUIRED)) {
    for (const field of fields) {
      assert.match(schema, new RegExp(`"${field}"`), `${model}.${field} missing from schema.ts`);
    }
  }
});

test("fields_get contract against test copy (skipped without API key)", async (t) => {
  if (!process.env.ODOO_TEST_COPY_API_KEY?.trim()) {
    t.skip("ODOO_TEST_COPY_API_KEY not set");
    return;
  }
  const uuid = await odoo("ir.config_parameter", "get_param", { key: "database.uuid" });
  assert.equal(uuid, UUID);

  for (const [model, fields] of Object.entries(REQUIRED)) {
    const meta = await odoo(model, "fields_get", { attributes: ["type", "string"] });
    assert.ok(meta && typeof meta === "object", `${model} fields_get`);
    for (const field of fields) {
      assert.ok(meta[field], `${model}.${field} missing on test copy`);
    }
  }

  // Instructors / Academy pipelines must not see empty team_ids stages
  const instructors = (await odoo("crm.team", "search_read", {
    domain: [["name", "=", "Instructors"]],
    fields: ["id"],
    limit: 1,
  }))[0];
  const academy = (await odoo("crm.team", "search_read", {
    domain: [["name", "=", "Academy"]],
    fields: ["id"],
    limit: 1,
  }))[0];
  assert.ok(instructors && academy, "Instructors and Academy teams exist");
  const stages = await odoo("crm.stage", "search_read", {
    domain: [],
    fields: ["id", "name", "team_ids"],
    limit: 200,
  });
  const empty = stages.filter((s) => !(s.team_ids || []).length);
  assert.equal(empty.length, 0, `empty team_ids stages still bleed: ${JSON.stringify(empty)}`);
  const instr = stages.filter((s) => (s.team_ids || []).includes(instructors.id));
  assert.deepEqual(
    instr.map((s) => s.name).sort(),
    ["Agreement Review", "Course Proposal", "Instructor Fit Review", "New Enquiry", "Won"].sort(),
  );
  const acad = stages.filter((s) => (s.team_ids || []).includes(academy.id));
  assert.deepEqual(acad.map((s) => s.name).sort(), ["Enrolled", "Lost", "New", "Qualified"].sort());
});
