import test from "node:test";
import assert from "node:assert/strict";
import {
  createTngoEnquiryFixture as fixture,
  testDomain,
} from "./helpers/tngo-enquiry-fixture.mjs";

test("each explicit intent persists its own consented route with exact evidence", async (t) => {
  for (const route of testDomain.TNGO_ENQUIRY_ROUTES) {
    const f = await fixture(t);
    const response = await f.post({ intent: route.intent });
    assert.equal(response.status, 201);
    const receipt = await response.json();
    const replay = await f.post({ intent: route.intent });
    assert.equal(replay.status, 200);
    assert.equal((await replay.json()).reference, receipt.reference);
    assert.equal(f.counts().brand_enquiries, 1);
    assert.equal(f.counts().outbox_events, 1);
    const enquiry = f.raw.prepare("SELECT * FROM brand_enquiries").get();
    assert.equal(enquiry.recipient_label, route.label);
    const proof = f.raw.prepare("SELECT * FROM tngo_enquiry_routing").get();
    assert.equal(proof.route_id, route.id);
    const audit = JSON.parse(
      f.raw
        .prepare("SELECT payload_json FROM audit_events WHERE action='brand_enquiry.created'")
        .get().payload_json,
    );
    assert.deepEqual(audit, {
      channelId: enquiry.channel_id,
      routeId: route.id,
      publicReference: enquiry.public_reference,
    });
  }
});

test("every intent is available once the channel and migration are ready", async (t) => {
  const f = await fixture(t);
  const state = await (await f.route.GET()).json();
  assert.equal(state.available, true);
  assert.equal(state.routes.length, testDomain.TNGO_ENQUIRY_ROUTES.length);
  assert.ok(state.routes.every((route) => route.available));
  assert.ok(!JSON.stringify(state).includes("teamId"));
  assert.ok(!JSON.stringify(state).includes("stageId"));
});

test("unknown intent and injected routing fields cannot become enquiry authority", async (t) => {
  const f = await fixture(t);
  for (const fields of [
    { intent: undefined },
    { intent: null },
    { intent: "Creator" },
    { intent: "tngo.creator" },
    { intent: {} },
    { intent: "manufacturer" },
    { intent: "creator", companyId: 1 },
    { intent: "creator", teamId: 4 },
    { intent: "teaching", stageId: 10 },
    { intent: "brand", routeId: "tngo.advertising" },
  ]) {
    assert.equal((await f.post(fields)).status, 400);
  }
  assert.equal(f.control.batchCalls, 0);
  assert.equal((await f.post({ intent: "creator" })).status, 201);
  assert.equal((await f.post({ intent: "brand" })).status, 409);
  assert.equal(f.counts().outbox_events, 1);
});
