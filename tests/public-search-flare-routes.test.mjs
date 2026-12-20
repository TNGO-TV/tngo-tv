import assert from "node:assert/strict";
import test from "node:test";
import { load, studiosFixture } from "./helpers/studios-fixture.mjs";

test("public channel Flare listing rejects invalid slugs before reading and never caches visitor responses", async () => {
  let reads = 0;
  const { GET } = await load("app/api/v1/channels/[slug]/flares/route.ts", {
    listPublicFlares: async (slug, options) => {
      reads++;
      assert.equal(slug, "pof-usa");
      assert.equal(options.id, "selected");
      return [];
    },
    issueFlareVisitor: async () => ({ setCookie: "visitor=fixture; HttpOnly" }),
  });
  const request = new Request("https://tngo.tv/?id=selected");
  const get = (slug) => GET(request, { params: Promise.resolve({ slug }) });
  assert.equal((await get("../invalid")).status, 400);
  assert.equal(reads, 0);
  const response = await get("pof-usa");
  assert.deepEqual(await response.json(), { items: [] });
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("set-cookie"), "visitor=fixture; HttpOnly");
  assert.equal(reads, 1);
});

test("public search checks sign-in and consumes the migrated per-viewer allowance before returning results", async (t) => {
  const fixture = await studiosFixture();
  t.after(() => fixture.close());
  const { SocialError } = await load("lib/domain/social.ts");
  const { socialReply } = await load("lib/server/social-http.ts", { SocialError });
  const { sha256Hex } = await load("lib/server/crypto.ts");
  t.mock.timers.enable({ apis: ["Date"], now: 1800000000000 });
  let authenticated = false;
  let searches = 0;
  const { GET } = await load("app/api/search/route.ts", {
    requireViewer: async () =>
      authenticated
        ? { principal: { accountUserId: "viewer@example.invalid" } }
        : { response: new Response(null, { status: 401 }) },
    sha256Hex,
    SocialError,
    socialReply,
    SEARCH_TABS: ["all"],
    getD1: () => fixture.db,
    currentSocialProfile: async () => {
      throw new SocialError("PROFILE_REQUIRED", 409);
    },
    searchPublished: async (query, tab, viewer) => {
      searches++;
      assert.equal(query, "x".repeat(100));
      assert.equal(tab, "all");
      assert.equal(viewer, null);
      return [];
    },
  });
  const request = new Request("https://tngo.tv/api/search?tab=unknown&q=" + "x".repeat(101), {
    headers: { "cf-connecting-ip": "198.51.100.42" },
  });
  const visitorResponse = await GET(request);
  assert.equal(visitorResponse.status, 200);
  assert.deepEqual(await visitorResponse.json(), []);
  assert.equal(searches, 1);
  authenticated = true;
  const accepted = await GET(request);
  assert.equal(accepted.status, 200);
  assert.equal(accepted.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await accepted.json(), []);
  const hash = await sha256Hex("search\nviewer@example.invalid");
  fixture.raw.prepare("UPDATE tngo_search_limits SET count=60 WHERE viewer_hash=?").run(hash);
  const limited = await GET(request);
  assert.equal(limited.status, 429);
  assert.deepEqual(await limited.json(), { error: "RATE_LIMITED" });
  assert.equal(searches, 2);
});
