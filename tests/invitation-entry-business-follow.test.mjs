import assert from "node:assert/strict";
import test from "node:test";
import { load, insert, studiosFixture } from "./helpers/studios-fixture.mjs";
import { asCustomer, getCustomerContext } from "./helpers/customer-context.mjs";

test("invitation entry exchanges a current invitation for a private cookie only on the same origin", async (t) => {
  const f = await studiosFixture();
  t.after(f.close);
  const crypto = await load("lib/server/crypto.ts");
  const requests = await load("lib/server/request.ts", { getCustomerContext });
  const brand = await load("lib/server/brand-studio.ts");
  const invites = await load("lib/server/invitations.ts", {
    ...crypto,
    ...brand,
    ...(await load("lib/domain/invitations.ts")),
  });
  const route = await load("app/api/invitations/route.ts", {
    ...requests,
    ...crypto,
    ...invites,
    ...brand,
    getD1: () => f.db,
    getCustomerContext,
  });
  const token = "a".repeat(43),
    hash = await crypto.sha256Hex(token);
  insert(f.raw, "invitations", {
    id: "entry",
    email: "viewer@example.test",
    role: "viewer",
    token_hash: hash,
    status: "invited",
    expires_at: "2099-01-01T00:00:00.000Z",
  });
  const post = (origin = "https://tngo.tv") =>
    route.POST(
      new Request("https://tngo.tv/api/invitations", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify({ token }),
      }),
    );
  const denied = await post("https://invalid.example");
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.has("set-cookie"), false);
  const anonymous = await post();
  assert.equal(anonymous.status, 200);
  const cookie = anonymous.headers.get("set-cookie");
  assert.ok(cookie.includes(hash));
  assert.ok(!cookie.includes(token));
  for (const flag of ["HttpOnly", "SameSite=Lax", "Secure"]) assert.ok(cookie.includes(flag));
  assert.equal(new URL((await anonymous.json()).next, "https://tngo.tv").pathname, "/sign-up");
  const customer = await asCustomer("viewer@example.test", "clerk:user_fixture", () => post());
  assert.deepEqual(await customer.json(), { next: "/invite/accept" });
  f.raw.prepare("UPDATE invitations SET status=? WHERE id=?").run("revoked", "entry");
  const revoked = await post();
  assert.equal(revoked.status, 410);
  assert.equal(revoked.headers.has("set-cookie"), false);
});

test("business follow reads and changes only the current viewer's relationship to a published channel", async (t) => {
  const f = await studiosFixture();
  t.after(f.close);
  insert(f.raw, "channels", {
    id: "business_fixture",
    organization_id: "org_tngo",
    slug: "fixture-business",
    channel_type: "business",
    verification_status: "verified",
    publishing_status: "active",
    name: "Business fixture",
  });
  for (const [id, type, channel] of [
    ["viewer", "viewer", null],
    ["target", "brand", "business_fixture"],
  ]) {
    insert(f.raw, "social_profiles", {
      id,
      account_user_id: "clerk:user_" + id,
      name: id,
      type,
      channel_id: channel,
    });
  }
  const requests = await load("lib/server/request.ts", { getCustomerContext });
  const social = await load("lib/server/social.ts", {
    ...requests,
    ...(await load("lib/domain/social.ts")),
    getCustomerContext,
    getD1: () => f.db,
  });
  let published = true;
  const route = await load("app/api/account/businesses/[slug]/follow/route.ts", {
    ...social,
    getD1: () => f.db,
    getPublishedBusinessProfile: async (slug) => published && slug === "fixture-business",
  });
  const path = "https://tngo.tv/api/account/businesses/fixture-business/follow";
  const call = (method, origin = "https://tngo.tv") =>
    route[method](new Request(path, { method, headers: { origin } }), {
      params: Promise.resolve({ slug: "fixture-business" }),
    });
  assert.equal((await call("GET")).status, 401);
  await asCustomer("viewer@example.test", "clerk:user_viewer", async () => {
    assert.deepEqual(await (await call("GET")).json(), { following: false });
    assert.equal((await call("PUT", "https://invalid.example")).status, 403);
    assert.deepEqual(await (await call("PUT")).json(), { following: true });
    assert.deepEqual(await (await call("GET")).json(), { following: true });
    assert.deepEqual(await (await call("DELETE")).json(), { following: false });
    published = false;
    assert.equal((await call("PUT")).status, 404);
    assert.equal(
      f.raw.prepare("SELECT count(*) AS n FROM social_follows WHERE follower_id=?").get("viewer").n,
      0,
    );
  });
});
