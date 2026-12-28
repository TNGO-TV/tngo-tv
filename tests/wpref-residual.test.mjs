import assert from "node:assert/strict";
import test from "node:test";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

test("W19/W20: competing PATCHes share one revision and Social rejects stale and unconfirmed saves", async (t) => {
  const f = await d1Fixture(t);
  const accountUserId = "trigger:race";
  f.raw
    .exec(`INSERT INTO social_profiles(id,account_user_id,name,bio,privacy,status,settings_json,interests_json,created_at,updated_at)
    VALUES('p','trigger:race','Member','','private','active','{"notifications":{"message":false}}','[]','2026-01-01','2026-01-01')`);
  const route = await loadD1Module("app/api/account/preferences/route.ts", {
    ...f.deps,
    getCustomerContext: () => ({ user: { accountUserId } }),
    accountRequestScope: async () => "fixture",
    accountScopeMatches: async (req) => req.headers.get("x-tngo-account-scope") === "fixture",
  });
  const url = "https://fixture.invalid/api/account/preferences";
  const read = async () => (await route.GET(new Request(url))).json();
  const patch = (body, scope = "fixture") =>
    route.PATCH(
      new Request(url, {
        method: "PATCH",
        headers: {
          origin: "https://fixture.invalid",
          "content-type": "application/json",
          "x-tngo-account-scope": scope,
        },
        body: JSON.stringify(body),
      }),
    );
  const { revision } = await read();
  assert.ok(revision);
  const writes = await Promise.all([
    patch({ expectedRevision: revision, comments: "followers" }),
    patch({ expectedRevision: revision, notifications: { email: false } }),
  ]);
  assert.deepEqual(writes.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await patch({ privacy: "public" })).status, 409);
  assert.equal((await patch({ notifications: { message: true } })).status, 409);
  assert.equal((await patch({ privacy: "public" }, "different")).status, 409);
  const social = await loadD1Module("lib/server/social-community.ts", f.deps);
  const input = {
    privacy: "private",
    comments: "everyone",
    notifications: { follow: true, hit: true, miss: true, flip: true, comment: true, reply: true },
  };
  await assert.rejects(social.saveSocialSettings("p", { ...input, expectedRevision: revision }), {
    status: 409,
  });
  await assert.rejects(social.saveSocialSettings("p", { ...input, privacy: "public" }), {
    status: 409,
  });
  await social.saveSocialSettings("p", input);
  const current = await read();
  assert.equal(current.notifications.message, false);
  assert.equal(current.privacy, "private");
  assert.equal(
    (await patch({ expectedRevision: current.revision, notifications: { message: true } })).status,
    200,
  );
  assert.equal((await read()).notifications.message, true);

  const next = await read();
  await assert.rejects(
    social.saveSocialSettings("p", { privacy: "followers", expectedRevision: next.revision }),
    { code: "VISIBILITY_CONFIRMATION_REQUIRED" },
  );
  const accepted = await social.saveSocialSettings("p", {
    privacy: "followers",
    expectedRevision: next.revision,
    confirmBroadenVisibility: true,
  });
  assert.equal(accepted.revision, (await read()).revision);
  const disabled = await social.saveSocialSettings("p", {
    expectedRevision: accepted.revision,
    notifications: { message: false },
  });
  assert.equal(disabled.revision, (await read()).revision);
  assert.equal((await read()).privacy, "followers");
  assert.equal((await read()).notifications.message, false);
  await assert.rejects(
    social.saveSocialSettings("p", {
      expectedRevision: accepted.revision,
      privacy: "public",
      confirmBroadenVisibility: true,
    }),
    { code: "PREFERENCES_CONFLICT" },
  );
});
