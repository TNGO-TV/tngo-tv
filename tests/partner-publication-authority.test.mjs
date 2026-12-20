import assert from "node:assert/strict";
import test from "node:test";
import { studiosFixture, load } from "./helpers/studios-fixture.mjs";
const req = (method, body) =>
  new Request("http://fixture.test/api/studio/partner-messages", {
    method,
    headers: {
      origin: "http://fixture.test",
      "content-type": "application/json",
      "idempotency-key": "independent-review-revoke",
    },
    body: JSON.stringify(body),
  });
const context = { params: Promise.resolve({ messageId: "partner_house_origin_v11" }) };
for (const method of ["POST", "PATCH", "DELETE"])
  for (const change of ["revoked", "demoted", "removed"])
    test(method + " " + change + " owner produces no row change/audit/outbox", async (t) => {
      const f = await studiosFixture();
      t.after(f.close);
      const owner = await load("lib/server/studio.ts", {
        getD1: () => f.db,
        apiError: f.deps.apiError,
        requireSameOrigin: f.deps.requireSameOrigin,
        requireActor: () => ({ actor: f.auth.actor, response: null }),
        ownerIdentityAllowed: () => true,
        actorUserId: () => "clerk:fixture-owner",
      });
      const route = await f.route(
        method === "POST"
          ? "app/api/studio/partner-messages/route.ts"
          : "app/api/studio/partner-messages/[messageId]/route.ts",
        { requireStudioOwner: owner.requireStudioOwner },
      );
      const snapshot = () =>
        JSON.stringify({
          rows: f.raw.prepare("SELECT * FROM partner_messages ORDER BY id").all(),
          audits: f.raw.prepare("SELECT * FROM audit_events ORDER BY id").all(),
        });
      const before = snapshot(),
        batch = f.db.batch.bind(f.db);
      f.db.batch = async (statements) => {
        if (change === "revoked")
          f.raw
            .prepare(
              "UPDATE organization_memberships SET status='revoked' WHERE id='studio-fixture-owner'",
            )
            .run();
        if (change === "demoted")
          f.raw
            .prepare(
              "UPDATE organization_memberships SET role='brand_editor' WHERE id='studio-fixture-owner'",
            )
            .run();
        if (change === "removed")
          f.raw
            .prepare("DELETE FROM organization_memberships WHERE id='studio-fixture-owner'")
            .run();
        return batch(statements);
      };
      const input = {
        ...f.deps.housePartnerMessages[0],
        headline: "Publication after owner lost",
        publicationConfirmed: true,
        version: 1,
      };
      const response = await route[method](req(method, input), context);
      assert.equal(response.status, 403);
      assert.equal((await response.json()).error, "STUDIO_OWNER_REQUIRED");
      assert.equal(snapshot(), before);
    });
