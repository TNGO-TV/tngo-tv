import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  createTngoEnquiryFixture as fixture,
  TNGO_TEST_ENQUIRY as payload,
} from "./helpers/tngo-enquiry-fixture.mjs";
const hash = (value) => createHash("sha256").update(value).digest("hex");

test("availability is false until the canonical channel and migration are ready", async (t) => {
  for (const options of [{ channel: false }, { migration: false }]) {
    const f = await fixture(t, options);
    const response = await f.route.GET();
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.available, false);
    assert.equal(data.route.id, "tngo.advertising");
    assert.equal(data.limits.message, 2000);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal((await f.post()).status, 503);
    assert.equal(f.control.batchCalls, 0);
  }
  const f = await fixture(t);
  assert.equal((await (await f.route.GET()).json()).available, true);
  f.raw.exec("UPDATE channels SET channel_type='manufacturer' WHERE id='channel_tngo_originals'");
  assert.equal((await (await f.route.GET()).json()).available, false);
});

test("commits one enquiry, both audits, exact routing evidence and metadata-only outbox", async (t) => {
  const f = await fixture(t);
  const response = await f.post();
  assert.equal(response.status, 201);
  const receipt = await response.json();
  assert.equal(receipt.accepted, true);
  assert.match(receipt.reference, /^TNGO-\d{6}-[A-F0-9]{8}$/);
  assert.deepEqual(Object.keys(receipt).sort(), ["accepted", "reference"]);
  assert.deepEqual(f.counts(), {
    brand_enquiries: 1,
    audit_events: 2,
    tngo_enquiry_routing: 1,
    outbox_events: 1,
  });
  const e = f.raw.prepare("SELECT * FROM brand_enquiries").get();
  assert.equal(e.organization_id, "org_tngo");
  assert.equal(e.channel_id, "channel_tngo_originals");
  assert.equal(e.recipient_label, "TNGO TV Advertising & Sponsorships");
  assert.equal(e.recipient_email, "advertise@tngo.tv");
  assert.equal(e.version, 1);
  assert.equal(e.consent_confirmed, 1);
  assert.equal(e.status, "new");
  assert.equal(e.country, "");
  assert.equal(e.message_sha256, hash(payload.message));
  assert.equal(
    e.create_request_sha256,
    hash(
      JSON.stringify({
        channelId: e.channel_id,
        routeId: "tngo.advertising",
        name: payload.name,
        replyEmail: payload.replyEmail,
        country: "",
        subject: payload.subject,
        message: payload.message,
        consentConfirmed: true,
      }),
    ),
  );
  const evidence = f.raw.prepare("SELECT * FROM tngo_enquiry_routing").get();
  assert.equal(evidence.enquiry_id, e.id);
  assert.equal(evidence.enquiry_version, 1);
  assert.equal(evidence.schema_version, 1);
  assert.equal(evidence.destination, "tngo");
  assert.equal(evidence.route_id, "tngo.advertising");
  assert.equal(evidence.source_request_sha256, e.create_request_sha256);
  const audit = f.raw.prepare("SELECT * FROM audit_events WHERE id=?").get(evidence.audit_event_id);
  assert.equal(audit.action, "brand_enquiry.tngo_route_confirmed");
  assert.equal(audit.entity_id, e.id);
  assert.deepEqual(JSON.parse(audit.payload_json), {
    schemaVersion: 1,
    destination: "tngo",
    enquiryId: e.id,
    enquiryVersion: 1,
    routeId: "tngo.advertising",
    consentConfirmed: true,
    recordedAt: e.created_at,
    channelId: e.channel_id,
    publicReference: e.public_reference,
    sourceRequestSha256: e.create_request_sha256,
  });
  const outbox = f.raw.prepare("SELECT * FROM outbox_events").get();
  assert.match(outbox.id, /^outbox_tngo_enquiry_/);
  assert.equal(outbox.topic, "tngo.enquiry.export");
  assert.equal(outbox.aggregate_type, "brand_enquiry");
  assert.equal(outbox.aggregate_id, e.id);
  assert.deepEqual(JSON.parse(outbox.payload_json), { id: e.id, version: 1 });
  assert.doesNotMatch(outbox.payload_json, /synthetic@example|192\.0\.2|Synthetic Person/);
  assert.ok(!audit.actor_email.includes("192.0.2"));
  assert.equal(outbox.processed_at, null);
});

test("same submission safely replays; changed content conflicts without additional records", async (t) => {
  const f = await fixture(t);
  const created = await (await f.post()).json();
  const replay = await f.post();
  assert.equal(replay.status, 200);
  assert.deepEqual(await replay.json(), {
    accepted: true,
    reference: created.reference,
    replayed: true,
  });
  const conflict = await f.post({ subject: "Changed synthetic subject" });
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).error, "IDEMPOTENCY_CONFLICT");
  assert.deepEqual(f.counts(), {
    brand_enquiries: 1,
    audit_events: 2,
    tngo_enquiry_routing: 1,
    outbox_events: 1,
  });
});

test("a concurrent winner is reconciled after the initial lookup misses it", async (t) => {
  const f = await fixture(t);
  const receipt = await (await f.post()).json();
  f.control.hideReplayOnce = true;
  const replay = await f.post();
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).reference, receipt.reference);
  assert.deepEqual(f.counts(), {
    brand_enquiries: 1,
    audit_events: 2,
    tngo_enquiry_routing: 1,
    outbox_events: 1,
  });
  f.control.hideReplayOnce = true;
  assert.equal((await f.post({ subject: "Concurrent different payload" })).status, 409);
});

test("manufacturer records using the same submission key are never relabeled or exported", async (t) => {
  const f = await fixture(t);
  f.raw.exec(
    "INSERT INTO channels(id,organization_id,slug,name,channel_type) VALUES('manufacturer_synthetic','org_tngo','manufacturer','Synthetic manufacturer','manufacturer')",
  );
  f.raw
    .prepare(
      `INSERT INTO brand_enquiries(id,public_reference,organization_id,channel_id,recipient_label,recipient_email,sender_name,reply_email,
    subject,message,message_sha256,create_idempotency_key,create_request_sha256,consent_confirmed)
    VALUES('manufacturer_enquiry','TNGO-MANUFACTURER','org_tngo','manufacturer_synthetic','TNGo looking label','synthetic@example.invalid','Synthetic','synthetic@example.invalid','Synthetic','Synthetic message',?, ?,?,1)`,
    )
    .run("a".repeat(64), "synthetic-enquiry-key-0001", "b".repeat(64));
  assert.equal((await f.post()).status, 409);
  assert.deepEqual(f.counts(), {
    brand_enquiries: 1,
    audit_events: 0,
    tngo_enquiry_routing: 0,
    outbox_events: 0,
  });
});

test("forged routing, scope, metadata and false consent cannot save", async (t) => {
  const f = await fixture(t);
  for (const changes of [
    { routeId: "manufacturer.sales" },
    { channelId: "manufacturer_synthetic" },
    { destination: "tngo" },
    { organizationId: "org_other" },
    { companyId: 2 },
    { recipientEmail: "other@example.invalid" },
    { version: 2 },
    { persisted: true },
    { consentConfirmed: false },
    { consentConfirmed: "true" },
    { name: {} },
  ])
    assert.equal((await f.post(changes)).status, 400);
  assert.equal(f.control.batchCalls, 0);
});

test("same-origin, body, content-type, idempotency and honeypot guards precede writes", async (t) => {
  const f = await fixture(t);
  assert.equal(
    (await f.post({}, undefined, { headers: { origin: "https://foreign.invalid" } })).status,
    403,
  );
  assert.equal((await f.post({}, "short")).status, 400);
  assert.equal(
    (await f.post({}, undefined, { headers: { "content-type": "text/plain" } })).status,
    415,
  );
  assert.equal((await f.post({}, undefined, { body: "{" })).status, 400);
  assert.equal((await f.post({}, undefined, { body: "null" })).status, 400);
  assert.equal((await f.post({}, undefined, { body: "[]" })).status, 400);
  assert.equal(
    (await f.post({}, undefined, { headers: { "content-length": "20000" } })).status,
    413,
  );
  assert.equal((await f.post({ message: "x".repeat(13000) })).status, 413);
  assert.equal(
    (await f.post({ website: "synthetic-bot.invalid", consentConfirmed: false })).status,
    202,
  );
  assert.equal(f.control.batchCalls, 0);
});

test("normalization matches the committed-source canonical hash and never persists control characters", async (t) => {
  const f = await fixture(t);
  assert.equal(
    (
      await f.post({
        name: "  Synthetic\u0000 Person  ",
        replyEmail: "SYNTHETIC@EXAMPLE.INVALID",
        message: "First line\r\nSecond line",
      })
    ).status,
    201,
  );
  const e = f.raw.prepare("SELECT * FROM brand_enquiries").get();
  assert.equal(e.sender_name, "Synthetic  Person");
  assert.equal(e.reply_email, "synthetic@example.invalid");
  assert.equal(e.message, "First line\nSecond line");
  assert.equal(e.country, "");
  assert.equal(
    (
      await f.post(
        { name: "A".repeat(119) + " continued", subject: "B".repeat(159) + " continued" },
        "synthetic-truncation-key",
      )
    ).status,
    201,
  );
  const truncated = f.raw
    .prepare("SELECT sender_name,subject FROM brand_enquiries WHERE create_idempotency_key=?")
    .get("synthetic-truncation-key");
  assert.equal(truncated.sender_name, "A".repeat(119));
  assert.equal(truncated.subject, "B".repeat(159));
});

test("rate-limited zero-row insert creates no additional audit, evidence or outbox records", async (t) => {
  const f = await fixture(t);
  for (let i = 0; i < 3; i++)
    assert.equal((await f.post({}, `synthetic-email-key-${i}`)).status, 201);
  const counts = f.counts();
  const limited = await f.post({}, "synthetic-email-key-4");
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).error, "ENQUIRY_RATE_LIMIT");
  assert.deepEqual(f.counts(), counts);
});

test("client fingerprint throttles different emails without storing the IP", async (t) => {
  const f = await fixture(t);
  for (let i = 0; i < 5; i++)
    assert.equal(
      (await f.post({ replyEmail: `synthetic${i}@example.invalid` }, `synthetic-client-key-${i}`))
        .status,
      201,
    );
  const counts = f.counts();
  assert.equal(
    (await f.post({ replyEmail: "next@example.invalid" }, "synthetic-client-key-5")).status,
    429,
  );
  assert.deepEqual(f.counts(), counts);
});

test("any failed dependent operation rolls back the entire batch and keeps errors static", async (t) => {
  for (let index = 1; index <= 5; index++) {
    const f = await fixture(t);
    f.control.failAt = index;
    const response = await f.post();
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), {
      error: "ENQUIRY_SAVE_FAILED",
      message: "The enquiry could not be saved. Retry with the same submission key.",
    });
    assert.deepEqual(f.counts(), {
      brand_enquiries: 0,
      audit_events: 0,
      tngo_enquiry_routing: 0,
      outbox_events: 0,
    });
    f.control.failAt = -1;
    assert.equal((await f.post()).status, 201);
  }
});

test("a silently suppressed dependent insert still aborts before commit", async (t) => {
  for (const index of [1, 2, 3, 4]) {
    const f = await fixture(t);
    f.control.skipAt = index;
    assert.equal((await f.post()).status, 500);
    assert.deepEqual(f.counts(), {
      brand_enquiries: 0,
      audit_events: 0,
      tngo_enquiry_routing: 0,
      outbox_events: 0,
    });
  }
});

test("database readiness failures do not disclose errors and no transport is invoked", async (t) => {
  const f = await fixture(t);
  const original = globalThis.fetch;
  globalThis.fetch = () => {
    throw new Error("Unexpected external request");
  };
  try {
    assert.equal((await f.post()).status, 201);
    f.control.failReads = true;
    assert.equal((await (await f.route.GET()).json()).available, false);
    const response = await f.post();
    assert.equal(response.status, 503);
    assert.doesNotMatch(await response.text(), /secret-token|synthetic@example|SQL/);
  } finally {
    globalThis.fetch = original;
  }
});
