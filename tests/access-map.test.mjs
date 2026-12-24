import { loadD1Module } from "./support/academy-d1-fixture.mjs";
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import test from "node:test";
import { insert, load, studiosFixture } from "./helpers/studios-fixture.mjs";
const { PAYWALL_ENFORCED, ROUTE_ACCESS, routeAccess } = await loadD1Module("lib/domain/access.ts");

test("every app page and route has one explicit access rule", async () => {
  const files = await readdir(new URL("../app/", import.meta.url), { recursive: true });
  const seen = new Set();
  for (const file of files.filter((file) => /(^|\/)(route|page)\.[jt]sx?$/.test(file))) {
    const path =
      "/" +
      file
        .split("/")
        .slice(0, -1)
        .filter((segment) => !/^\(.+\)$/.test(segment))
        .join("/");
    assert.ok(!seen.has(path), file);
    seen.add(path);
    assert.ok(Object.hasOwn(ROUTE_ACCESS, path), file);
    const concrete = path.replace(/\[\[?[^\]]+\]\]?/g, "fixture");
    assert.ok(routeAccess(concrete), file);
  }
  assert.deepEqual(
    Object.keys(ROUTE_ACCESS)
      .filter((path) => !seen.has(path))
      .sort(),
    [
      "/_vinext/image",
      "/api/account/subscription/membership",
      "/api/internal/owner-backup",
      // Explicitly registered with their owning lanes ahead of the relevant lane merges.
      "/api/studio/settings-check",
      "/api/v1/homepage/slots/[slot]/playback",
      "/robots.txt",
      "/sitemap.xml",
      "/social",
      "/social/security",
    ].filter((path) => !seen.has(path)),
  );
  assert.equal(PAYWALL_ENFORCED, true);
  assert.equal(routeAccess("/unmapped-route"), undefined);
  // No Clerk proxy route: the browser talks to Clerk's own frontend API domain.
  assert.equal(routeAccess("/__clerk/v1/client"), undefined);
  assert.equal(routeAccess("/_vinext/image"), "visitor");
});

test("the security explainer is public to read without changing Social writes or messaging access", () => {
  for (const method of ["GET", "HEAD"])
    assert.equal(routeAccess("/social/security", method), "visitor");
  for (const method of ["POST", "PUT", "PATCH", "DELETE"])
    assert.equal(routeAccess("/social/security", method), "member_unverified");
  for (const path of [
    "/social/security/extra",
    "/social/security/messages",
    "/social/security-other",
    "/social/messages",
    "/social/messages/example",
  ])
    for (const method of ["GET", "HEAD", "POST"])
      assert.equal(routeAccess(path, method), "member_unverified");
  assert.equal(routeAccess("/api/social/messages", "GET"), "member_unverified");
  assert.equal(routeAccess("/api/social/messages/example", "POST"), "member");
});

test("public pages, playback, community actions and handler-owned credentials", () => {
  for (const [path, method, level] of [
    ["/brands/fixture/library.rsc", "GET", "visitor"],
    ["/academy", "GET", "visitor"],
    ["/creators/onboarding", "GET", "member_unverified"],
    ["/sign-in", "GET", "visitor"],
    ["/invite", "GET", "visitor"],
    ["/invite/accept", "GET", "signed_in"],
    ["/api/invitations", "POST", "machine"],
    ["/api/invitations/accept", "POST", "signed_in"],
    ["/api/studio/settings-check", "GET", "studio"],
    ...["GET", "POST", "DELETE"].map((method) => ["/api/studio/owners", method, "studio"]),
    // Free tier: playback handlers apply the free rules (meter, 720p, checks, Stories for members).
    ["/api/v1/homepage/slots/lead/playback", "GET", "member_unverified"],
    ["/watch", "GET", "visitor"],
    ["/watch/films/fixture", "GET", "visitor"],
    ["/academy/courses/fixture/preview/lesson", "GET", "visitor"],
    ["/academy/library", "GET", "member_unverified"],
    ["/api/v1/tngo-enquiries", "GET", "visitor"],
    ["/api/v1/tngo-enquiries", "POST", "member_unverified"],
    ["/api/v1/official-channel-media/item/playback", "GET", "visitor"],
    ["/api/v1/creator-films/item/playback", "GET", "visitor"],
    ["/api/v1/business-films/item/playback", "GET", "visitor"],
    ["/api/v1/watch/item/actions", "POST", "member_unverified"],
    ["/api/mobile/v1/films/example/playback", "GET", "visitor"],
    ["/api/social/profiles/example/follow", "POST", "member"],
    ["/api/social/messages/example", "POST", "member"],
    ["/api/social/messages/example/read", "POST", "member_unverified"],
    ["/api/social/comments", "POST", "member"],
    ["/api/social/stories/example/play", "POST", "member_unverified"],
    ["/api/social/story-source/example", "GET", "machine"],
    ["/api/social/story-source/example", "HEAD", "member_unverified"],
    ["/api/social/story-source/example", "POST", "member_unverified"],
    ["/api/social/story-source/example/other", "GET", "member_unverified"],
    ["/api/social/story-source", "GET", "member_unverified"],
    ["/api/social/flares", "POST", "member"],
    ["/api/social/flares/example/reaction", "POST", "member_unverified"],
    ["/api/social/moderation", "GET", "studio"],
    ["/api/shop/studio/products", "POST", "studio"],
    ["/api/shop/images/example", "GET", "visitor"],
    ["/api/shop/gallery/example/angle", "HEAD", "visitor"],
    ["/api/shop/images/example", "PUT", "member_unverified"],
    ["/api/shop/studio/images/example", "GET", "studio"],
    ["/api/shop/cart", "GET", "member_unverified"],
    ...["GET", "HEAD"].map((method) => ["/social", method, "visitor"]),
    ...["POST", "PUT", "PATCH", "DELETE"].map((method) => ["/social", method, "member_unverified"]),
    ...[
      "messages",
      "notifications",
      "profile",
      "profiles/example",
      "create",
      "stories",
      "stories/create",
      "flares/example",
      "bunker",
      "settings",
    ].map((path) => [`/social/${path}`, "GET", "member_unverified"]),
    ["/api/webhooks/stripe-academy", "POST", "machine"],
    ["/api/account/community-verification", "POST", "signed_in"],
    ["/api/account/subscription/membership", "POST", "signed_in"],
    ["/api/account/subscription/membership/manage", "POST", "signed_in"],
  ])
    assert.equal(routeAccess(path, method), level, method + " " + path);
});

test("access derives from the current customer, paid membership and unexpired approval", async (t) => {
  const { raw, db: database, close } = await studiosFixture();
  t.after(close);
  const account = "clerk:user_fixture";
  const customer = { accountUserId: account };
  let user = null,
    membershipReads = 0,
    verificationReads = 0;
  const db = {
    withSession(hint) {
      membershipReads++;
      return database.withSession(hint);
    },
    prepare(query) {
      verificationReads++;
      return database.prepare(query);
    },
  };
  const { getAccess } = await load("lib/server/access.ts", {
    getCustomerContext: () => ({ user, db }),
    ...(await load("lib/server/membership-state.ts")),
    ...(await load("lib/server/community-verification-state.ts")),
  });
  assert.deepEqual(await getAccess(), { level: "visitor", user: null });
  assert.equal(membershipReads, 0);
  user = customer;
  assert.deepEqual(await getAccess(), { level: "visitor", user: customer });
  assert.equal(verificationReads, 0);

  const future = new Date(Date.now() + 86400000).toISOString();
  insert(raw, "memberships", {
    account_user_id: account,
    status: "active",
    current_period_end: future,
    cancel_at_period_end: 1,
    version: 1,
  });
  assert.deepEqual(await getAccess(), { level: "member_unverified", user });
  insert(raw, "community_member_profiles", { account_user_id: account, display_name: "Fixture" });
  insert(raw, "community_verifications", {
    account_user_id: account,
    status: "approved",
    version: 1,
    reviewed_at: new Date().toISOString(),
    reviewer_account_id: "reviewer",
    method: "assisted_identity_review",
    evidence_reference: "fixture",
    expires_at: future,
  });
  assert.deepEqual(await getAccess(), { level: "member", user });
  raw
    .prepare("UPDATE community_verifications SET expires_at=? WHERE account_user_id=?")
    .run(new Date(0).toISOString(), account);
  assert.deepEqual(await getAccess(), { level: "member_unverified", user });
  raw.prepare("UPDATE memberships SET status='refunded' WHERE account_user_id=?").run(account);
  assert.deepEqual(await getAccess(), { level: "visitor", user });
  assert.equal(verificationReads, 3);
});

test("account deletion information permits only public reads without opening account actions", () => {
  for (const method of ["GET", "HEAD"])
    assert.equal(routeAccess("/account/delete", method), "visitor");
  for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
    assert.equal(routeAccess("/account/delete", method), "signed_in");
  for (const path of [
    "/account",
    "/account/settings",
    "/api/account/delete",
    "/api/account/vault-contact",
  ])
    for (const method of ["GET", "HEAD", "POST", "DELETE"])
      assert.equal(routeAccess(path, method), "signed_in", `${method} ${path}`);
  for (const path of [
    "/account/delete/extra",
    "/account/delete-other",
    "/api/account/delete/extra",
  ])
    assert.notEqual(routeAccess(path), "visitor", path);
});
