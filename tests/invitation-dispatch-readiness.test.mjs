import test from "node:test";
import assert from "node:assert/strict";
import { load, studiosFixture } from "./helpers/studios-fixture.mjs";
const dispatch = "app/api/studio/invitations/dispatch/route.ts";
const owner = async () => ({ actor: "owner" });
test("readiness distinguishes missing settings, a verified sender and unavailable provider", async () => {
  const { EmailUnavailable } = await load("lib/server/email/transport.ts");
  const ses = await load("lib/server/email/ses.ts", { EmailUnavailable });
  const env = {};
  let verified = false;
  let unavailable = false;
  const read = () =>
    ses.sesReadiness(env, async (url, request) => {
      if (unavailable) throw new Error("Network unavailable");
      if (url.endsWith("/account"))
        return Response.json({ ProductionAccessEnabled: true, SendingEnabled: true });
      const action = new URLSearchParams(request.body).get("Action");
      if (action === "GetSendQuota")
        return new Response(
          "<Max24HourSend>1200</Max24HourSend><MaxSendRate>10</MaxSendRate><SentLast24Hours>30</SentLast24Hours>",
        );
      assert.equal(action, "GetIdentityVerificationAttributes");
      return new Response(
        "<VerificationStatus>" + (verified ? "Success" : "Pending") + "</VerificationStatus>",
      );
    });
  const route = await load(dispatch, {
    env,
    ...ses,
    sesReadiness: read,
    requireStudioOwner: owner,
    logError: () => {},
  });
  const get = () => route.GET(new Request("https://tngo.tv/api/studio/invitations/dispatch"));
  assert.equal((await (await get()).json()).configured, false);
  Object.assign(env, {
    AWS_REGION: "us-east-1",
    AWS_ACCESS_KEY_ID: "fixture",
    AWS_SECRET_ACCESS_KEY: "fixture",
    SES_FROM_EMAIL: "invite@example.invalid",
  });
  assert.equal((await (await get()).json()).ready, false);
  verified = true;
  assert.equal((await (await get()).json()).ready, true);
  unavailable = true;
  const response = await get();
  assert.equal(response.status, 503);
  assert.equal((await response.json()).ready, false);
});
test("the authenticated event route handles bounces, complaints and early feedback without permitting requeue", async () => {
  const f = await studiosFixture();
  try {
    const { failInvitationDelivery } = await load("lib/server/invitation-delivery.ts");
    const { sha256Hex } = await load("lib/server/crypto.ts");
    const { readBoundedJson } = await load("lib/server/brand-studio.ts");
    const secret = "f".repeat(40);
    const route = await load("app/api/internal/email/delivery-events/route.ts", {
      env: { SES_EVENT_TOKEN: secret },
      sha256Hex,
      getD1: () => f.db,
      readBoundedJson,
      failInvitationDelivery,
    });
    for (const [i, kind] of ["Bounce", "Complaint"].entries()) {
      const messageId = "receipt-" + i,
        email = "member-" + i + "@example.invalid",
        id = "invite-" + i;
      f.raw
        .prepare(
          "INSERT INTO invitations(id,email,role,token_hash,expires_at,invited_by,created_at,updated_at) VALUES(?,?,'viewer',?,'2099','owner','now','now')",
        )
        .run(id, email, String(i).repeat(64));
      const insert = f.raw.prepare(
        "INSERT INTO invitation_delivery_queue(id,email,role,actor,created_at,updated_at,invite_id,state,message_id) VALUES(?,?,'viewer','owner','now','now',?,'sending',?)",
      );
      insert.run(id, email, id, i === 0 ? messageId : null);
      const post = () =>
        route.POST(
          new Request("https://tngo.tv/api/internal/email/delivery-events", {
            method: "POST",
            headers: { authorization: "Bearer " + secret },
            body: JSON.stringify({ eventType: kind, mail: { messageId } }),
          }),
        );
      assert.equal((await post()).status, 200);
      if (i)
        f.raw
          .prepare("UPDATE invitation_delivery_queue SET state='sent',message_id=? WHERE id=?")
          .run(messageId, id);
      assert.equal((await post()).status, 200);
      assert.equal(
        f.raw.prepare("SELECT status FROM invitations WHERE id=?").get(id).status,
        "failed",
      );
      assert.equal(
        f.raw.prepare("SELECT failure FROM invitation_delivery_queue WHERE id=?").get(id).failure,
        kind,
      );
      assert.throws(() => insert.run("retry", email, id, null), /Recipient already queued/);
    }
  } finally {
    f.close();
  }
});
test("batch dispatch respects the owner's count, rate and stop signal", async () => {
  let calls = 0;
  const controller = new AbortController();
  const route = await load(dispatch, {
    env: {},
    requireStudioOwner: owner,
    logError: () => {},
    getD1: () => ({}),
    sesReadiness: async () => ({ ready: true, max24HourSend: 1000, sentLast24Hours: 0 }),
    dispatchInvitationInvite: async (_db, _env, _origin, rate) => {
      assert.equal(rate, 2);
      calls++;
      return { sent: true, retryAfterMs: 0 };
    },
  });
  const call = () =>
    route.POST(
      new Request("https://tngo.tv/api/studio/invitations/dispatch?batchSize=3&perSecond=2", {
        method: "POST",
        signal: controller.signal,
      }),
    );
  assert.equal((await (await call()).json()).sentCount, 3);
  controller.abort();
  assert.equal((await (await call()).json()).sentCount, 0);
  assert.equal(calls, 3);
});
