// Task 8 (CRM): routed TNGO enquiries become Odoo CRM leads exactly once, tagged
// with the enquiry reference and source digest, and are then acknowledged in the app.
import assert from "node:assert/strict";
import test from "node:test";
import { createCommittedEnquirySource } from "../lib/server/odoo-enquiry-source/index.js";
import { createTngoEnquiryFixture, loadTngoTestModule as load, testCrypto, testDomain, testRouting } from "./helpers/tngo-enquiry-fixture.mjs";

function fakeCrm() {
  const leads = [], calls = [];
  let next = 900;
  const call = async (model, method, body) => {
    calls.push(model + "." + method);
    if (model === "res.country") return [{ id: 7 }];
    if (model !== "crm.lead") throw new Error("unexpected " + model);
    if (method === "search_read") return leads.filter(l => l.x_tngo_enquiry_ref === body.domain[0][2]).map(l => ({ id: l.id, x_tngo_enquiry_hash: l.x_tngo_enquiry_hash, team_id: [l.team_id, "Team"] }));
    if (method === "create") { const lead = { id: next++, ...body.vals_list[0] }; leads.push(lead); return [lead.id]; }
    throw new Error("unexpected " + method);
  };
  return { leads, calls, call };
}

async function harness(t) {
  const f = await createTngoEnquiryFixture(t);
  const delivery = await load("lib/server/odoo-enquiry-delivery.ts", { createCommittedEnquirySource, ...testCrypto, ...testDomain });
  const api = await load("lib/server/odoo-enquiry-crm.ts", { ...delivery });
  const odoo = fakeCrm();
  const routing = testRouting.parseTngoEnquiryRouting(f.env.TNGO_ODOO_CRM_ROUTES_JSON);
  const crm = api.createOdooEnquiryCrm({ db: f.db, call: odoo.call, routing, claim: (_key, task) => task() });
  return { ...f, delivery, odoo, routing, crm };
}

test("a routed enquiry becomes one Odoo lead on its team and is acknowledged", async t => {
  const h = await harness(t);
  assert.equal((await h.post()).status, 201);
  const results = await h.crm.deliverPending();
  assert.deepEqual(results.map(r => r.ok), [true]);
  assert.equal(h.odoo.leads.length, 1);
  const [lead] = h.odoo.leads;
  assert.match(lead.x_tngo_enquiry_ref, /\S/); assert.match(lead.x_tngo_enquiry_hash, /^[a-f0-9]{64}$/);
  assert.ok(h.routing.routes.some(r => r.teamId === lead.team_id && r.stageId === lead.stage_id));
  assert.equal(lead.user_id, false); assert.equal(lead.company_id, 1);
  assert.equal((await h.delivery.nextOdooEnquiries(h.db, h.routing.routes.map(r => r.routeId))).events.length, 0, "queue is empty");
  assert.deepEqual(await h.crm.deliverPending(), []);
  assert.equal(h.odoo.leads.length, 1);
});

test("a lost acknowledgement retries without creating a second lead", async t => {
  const h = await harness(t);
  assert.equal((await h.post()).status, 201);
  const allowed = h.routing.routes.map(r => r.routeId);
  const [event] = (await h.delivery.nextOdooEnquiries(h.db, allowed)).events;
  // Lead created in Odoo, but the app never recorded it.
  const failing = { ...h.db, batch: async () => { throw new Error("lost"); } };
  const api = await load("lib/server/odoo-enquiry-crm.ts", { ...h.delivery });
  await assert.rejects(api.createOdooEnquiryCrm({ db: failing, call: h.odoo.call, routing: h.routing, claim: (_k, task) => task() }).deliverOne(event.id, event.version));
  assert.equal(h.odoo.leads.length, 1);
  const results = await h.crm.deliverPending();
  assert.deepEqual(results.map(r => r.ok), [true]);
  assert.equal(h.odoo.leads.length, 1, "the existing lead is reused");
});

test("a lead whose stored digest differs is not silently reused", async t => {
  const h = await harness(t);
  assert.equal((await h.post()).status, 201);
  await h.crm.deliverPending();
  h.odoo.leads[0].x_tngo_enquiry_hash = "0".repeat(64);
  const allowed = h.routing.routes.map(r => r.routeId);
  const [event] = (await h.delivery.nextOdooEnquiries(h.db, allowed)).events;
  assert.equal(event, undefined, "already delivered enquiries are not re-sent");
});
