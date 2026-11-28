import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
const { ROUTE_ACCESS, routeAccess, PAYWALL_ENFORCED } = await load("lib/domain/access.ts");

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
      "/api/account/subscription/membership",
      "/api/internal/owner-backup",
      // Explicitly registered with their owning lanes ahead of the relevant lane merges.
      "/api/studio/settings-check",
      "/api/v1/homepage/slots/[slot]/playback",
      "/robots.txt",
      "/sitemap.xml",
    ].filter((path) => !seen.has(path)),
  );
  assert.equal(PAYWALL_ENFORCED, false);
  assert.equal(routeAccess("/unmapped-route"), undefined);
});

test("public pages, playback, community actions and handler-owned credentials", () => {
  for (const [path, method, level] of [
    ["/brands/fixture/library.rsc", "GET", "visitor"],
    ["/academy", "GET", "visitor"],
    ["/creators/onboarding", "GET", "member_unverified"],
    ["/sign-in", "GET", "visitor"],
    ["/api/studio/settings-check", "GET", "studio"],
    ...["GET", "POST", "DELETE"].map((method) => ["/api/studio/owners", method, "studio"]),
    ["/api/v1/homepage/slots/lead/playback", "GET", "member_unverified"],
    ["/api/v1/tngo-enquiries", "GET", "visitor"],
    ["/api/v1/tngo-enquiries", "POST", "member_unverified"],
    ["/api/v1/official-channel-media/item/playback", "GET", "member_unverified"],
    ["/api/mobile/v1/films/example/playback", "GET", "member_unverified"],
    ["/api/social/profiles/example/follow", "POST", "member"],
    ["/api/social/messages/example", "POST", "member"],
    ["/api/social/messages/example/read", "POST", "member_unverified"],
    ["/api/social/comments", "POST", "member"],
    ["/api/social/stories/example/play", "POST", "member_unverified"],
    ["/api/social/flares", "POST", "member"],
    ["/api/social/flares/example/reaction", "POST", "member_unverified"],
    ["/api/social/moderation", "GET", "studio"],
    ["/api/shop/studio/products", "POST", "studio"],
    ["/social", "GET", "member_unverified"],
    ["/api/webhooks/stripe-academy", "POST", "machine"],
    ["/api/account/community-verification", "POST", "signed_in"],
    ["/api/account/subscription/membership", "POST", "signed_in"],
    ["/api/account/subscription/membership/manage", "POST", "signed_in"],
  ])
    assert.equal(routeAccess(path, method), level, method + " " + path);
});

test("access derives from the current customer, paid membership and unexpired approval", async () => {
  const request = new Request("https://tngo.tv/watch");
  const customer = { accountUserId: "clerk:user_fixture" };
  let user = null,
    verified = false,
    verificationReads = 0;
  const { getAccess, customerAccess } = await load("lib/server/access.ts", {
    getCustomerContext: () => ({ user }),
    getCommunityVerification: async (id) => {
      assert.equal(id, customer.accountUserId);
      verificationReads++;
      return { verified };
    },
  });
  assert.deepEqual(await getAccess(request), { level: "visitor", user: null });
  user = customer;
  assert.deepEqual(await getAccess(request), { level: "visitor", user: customer });
  assert.equal(verificationReads, 0);
  const paid = async (id) => id === customer.accountUserId;
  assert.equal((await customerAccess(user, paid)).level, "member_unverified");
  verified = true;
  assert.equal((await customerAccess(user, paid)).level, "member");
  assert.equal(verificationReads, 2);
});
