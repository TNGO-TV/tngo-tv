import assert from "node:assert/strict";
import test from "node:test";
import { studiosFixture } from "./helpers/studios-fixture.mjs";

const fixedNow = "2026-10-08T10:00:00.000Z";
class FixedDate extends Date {
  constructor(...args) {
    super(...(args.length ? args : [fixedNow]));
  }
}
const request = (method, body) =>
  new Request("http://fixture.test/api/studio/partner-messages/partner_house_origin_v11", {
    method,
    headers: {
      origin: "http://fixture.test",
      "content-type": "application/json",
      "idempotency-key": "advert-review-fixture",
    },
    body: JSON.stringify(body),
  });
const context = { params: Promise.resolve({ messageId: "partner_house_origin_v11" }) };

for (const method of ["PATCH", "DELETE"]) {
  test(
    "partner " + method + " losing a same-timestamp race emits no false audit or outbox",
    async (t) => {
      const f = await studiosFixture();
      t.after(f.close);
      const route = await f.route("app/api/studio/partner-messages/[messageId]/route.ts", {
        Date: FixedDate,
      });
      const before = { audit: f.raw.prepare("SELECT count(*) n FROM audit_events").get().n };
      const batch = f.db.batch.bind(f.db);
      f.db.batch = async (statements) => {
        f.raw
          .prepare(
            "UPDATE partner_messages SET version=2,headline='Concurrent winner',updated_at=?,deleted_at=?,status=? WHERE id=?",
          )
          .run(
            fixedNow,
            method === "DELETE" ? fixedNow : null,
            method === "DELETE" ? "deleted" : "active",
            "partner_house_origin_v11",
          );
        return batch(statements);
      };
      const response = await route[method](
        request(method, { version: 1, publicationConfirmed: true, headline: "Losing content" }),
        context,
      );
      assert.equal(response.status, 409);
      assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events").get().n, before.audit);
      assert.equal(
        f.raw
          .prepare("SELECT headline FROM partner_messages WHERE id=?")
          .get("partner_house_origin_v11").headline,
        "Concurrent winner",
      );
    },
  );
  test(
    "partner " + method + " success emits exactly one matching audit and audit failure rolls back",
    async (t) => {
      const f = await studiosFixture();
      t.after(f.close);
      const before = f.raw
        .prepare("SELECT count(*) n FROM audit_events WHERE entity_type='partner_message'")
        .get().n;
      const response = await f.routes.partner[method](
        request(method, {
          version: 1,
          publicationConfirmed: true,
          headline: "Reviewed owner content",
        }),
        context,
      );
      assert.equal(response.status, method === "DELETE" ? 204 : 200);
      assert.equal(
        f.raw
          .prepare("SELECT count(*) n FROM audit_events WHERE entity_type='partner_message'")
          .get().n,
        before + 1,
      );
      const other = await studiosFixture();
      t.after(other.close);
      other.raw.exec(
        "CREATE TRIGGER reject_partner_audit BEFORE INSERT ON audit_events WHEN NEW.entity_type='partner_message' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
      );
      await assert.rejects(
        () =>
          other.routes.partner[method](
            request(method, {
              version: 1,
              publicationConfirmed: true,
              headline: "Never committed",
            }),
            context,
          ),
        /audit unavailable/,
      );
      assert.equal(
        other.raw
          .prepare("SELECT version FROM partner_messages WHERE id='partner_house_origin_v11'")
          .get().version,
        1,
      );
      assert.equal(
        other.raw
          .prepare("SELECT count(*) n FROM audit_events WHERE entity_type='partner_message'")
          .get().n,
        before,
      );
    },
  );
}
for (const method of ["POST", "PATCH", "DELETE"])
  for (const value of [null, [], 3, "string"]) {
    test("partner " + method + " rejects non-object JSON " + JSON.stringify(value), async (t) => {
      const f = await studiosFixture();
      t.after(f.close);
      const route = method === "POST" ? f.routes.partners : f.routes.partner;
      const result = await route[method](request(method, value), context);
      assert.equal(result.status, 400);
      assert.equal((await result.json()).error, "INVALID_JSON");
    });
  }
