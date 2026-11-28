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

for (const scenario of ["expired", "failed", "live"]) {
  test(`owner resend replaces one ${scenario} invitation and isolates feedback by receipt`, async () => {
    const f = await studiosFixture();
    try {
      const domain = await load("lib/domain/invitations.ts");
      const { sha256Hex } = await load("lib/server/crypto.ts");
      const { BrandStudioInputError, brandStudioError, readBoundedJson } = await load(
        "lib/server/brand-studio.ts",
        await load("lib/server/request.ts"),
      );
      const invites = await load("lib/server/invitations.ts", {
        ...domain,
        sha256Hex,
        BrandStudioInputError,
      });
      const messages = [];
      const service = await load("lib/server/invitation-delivery.ts", {
        ...invites,
        BrandStudioInputError,
        invitationEmail: ({ url }) => url,
        recordInvitationFunnel: async () => {},
        sesTransport: () => ({
          send: async (url) => {
            messages.push(new URL(url).hash.slice("#invite=".length));
            return { messageId: "mail-" + messages.length };
          },
        }),
      });
      const route = await load("app/api/studio/invitations/route.ts", {
        ...domain,
        ...service,
        ...invites,
        BrandStudioInputError,
        brandStudioError,
        readBoundedJson,
        requireStudioOwner: owner,
        getD1: () => f.db,
      });
      const post = (data) =>
        route.POST(
          new Request("https://tngo.tv/api/studio/invitations", {
            method: "POST",
            body: JSON.stringify(data),
          }),
        );
      const dispatcher = await load("app/api/studio/invitations/dispatch/route.ts", {
        ...service,
        env: {},
        requireStudioOwner: owner,
        getD1: () => f.db,
        sesReadiness: async () => ({ ready: true, max24HourSend: -1, maxSendRate: 10 }),
        logError: () => {},
      });
      const dispatch = async (signal) => {
        f.raw.exec("UPDATE invitation_delivery_control SET next_send_at=0");
        const response = await dispatcher.POST(
          new Request("https://tngo.tv/api/studio/invitations/dispatch", {
            method: "POST",
            signal,
          }),
        );
        return response.json();
      };
      assert.equal(
        (await post({ action: "send", role: "viewer", email: "resend@example.invalid" })).status,
        202,
      );
      assert.equal((await dispatch(AbortSignal.abort())).stopped, true);
      assert.equal((await dispatch()).sent, true);
      assert.equal((await dispatch()).empty, true);
      const oldHash = await sha256Hex(messages[0]);
      const { id } = await invites.findInvitationInvite(f.db, oldHash);
      if (scenario === "expired")
        f.raw.prepare("UPDATE invitations SET expires_at=? WHERE id=?").run("2000-01-01", id);
      if (scenario === "failed") await service.failInvitationDelivery(f.db, "mail-1", "Bounce");
      if (scenario === "live") {
        assert.equal((await post({ action: "resend", id })).status, 409);
        assert.equal((await invites.findInvitationInvite(f.db, oldHash)).id, id);
      }
      const resend = { action: "resend", id, confirm: scenario === "live" };
      assert.equal((await post(resend)).status, 202);
      assert.equal((await post(resend)).status, 409);
      assert.equal(await invites.findInvitationInvite(f.db, oldHash), null);
      assert.equal((await dispatch(AbortSignal.abort())).stopped, true);
      assert.equal((await dispatch()).sent, true);
      assert.equal((await dispatch()).empty, true);
      assert.equal(messages.length, 2);
      assert.notEqual(messages[0], messages[1]);
      for (const kind of ["Bounce", "Complaint"])
        await service.failInvitationDelivery(f.db, "mail-1", kind);
      assert.ok(await invites.findInvitationInvite(f.db, await sha256Hex(messages[1])));
      assert.equal(
        f.raw
          .prepare("SELECT count(*) n FROM invitation_delivery_queue WHERE superseded_at IS NULL")
          .get().n,
        1,
      );
    } finally {
      f.close();
    }
  });
}
