import test from "node:test";
import assert from "node:assert/strict";
import { load, studiosFixture } from "./helpers/studios-fixture.mjs";
const dispatch = "app/api/studio/invitations/dispatch/route.ts";
const owner = async () => ({ actor: "owner" });
test("readiness reports whether the EMAIL binding is there", async () => {
  const { EmailUnavailable } = await load("lib/server/email/transport.ts");
  const mail = await load("lib/server/email/cloudflare.ts", { EmailUnavailable });
  const env = {};
  const route = await load(dispatch, { env, ...mail, requireStudioOwner: owner });
  const get = async () =>
    (await route.GET(new Request("https://tngo.tv/api/studio/invitations/dispatch"))).json();
  assert.deepEqual(await get(), {
    configured: false,
    ready: false,
    reason: "Email sending is not set up for tngo.tv.",
  });
  env.EMAIL = { send: async () => ({ messageId: "cf-1" }) };
  assert.deepEqual(await get(), { configured: true, ready: true });
});
test("batch dispatch respects the owner's count, rate and stop signal", async () => {
  let calls = 0;
  const controller = new AbortController();
  const route = await load(dispatch, {
    env: {},
    requireStudioOwner: owner,
    getD1: () => ({}),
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
  test(`owner resend replaces one ${scenario} invitation and keeps one live delivery`, async () => {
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
        emailConfigured: () => true,
        emailTransport: () => ({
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
        emailConfigured: () => true,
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
      if (scenario === "failed") {
        f.raw.prepare("UPDATE invitations SET status='failed' WHERE id=?").run(id);
        f.raw
          .prepare(
            "UPDATE invitation_delivery_queue SET state='failed',failure='Delivery unavailable' WHERE message_id='mail-1'",
          )
          .run();
      }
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
