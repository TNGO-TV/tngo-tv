import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { storyMp4Fixture } from "./support/social-mp4-fixture.mjs";
import { studiosFixture } from "./helpers/studios-fixture.mjs";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";

test("each Social publishing, messaging and follow endpoint enforces the signed-in access level", async (t) => {
  const { db, raw } = await studiosFixture();
  t.after(() => raw.close());
  raw.exec(await readFile(new URL("../tests/fixtures/pages/social.sql", import.meta.url), "utf8"));
  raw
    .prepare(
      "INSERT INTO social_images(id,profile_id,object_key,width,height,created_at) VALUES(?,?,?,1080,1350,CURRENT_TIMESTAMP)",
    )
    .run("attached_image", "fixture_me", "local/image");
  raw
    .prepare(
      "INSERT INTO social_stories(id,profile_id,object_key,status,playback_id,duration,created_at) VALUES(?,?,?,'draft',?,1,CURRENT_TIMESTAMP)",
    )
    .run("ready_story", "fixture_me", "local/ready", "localPlayback");
  const account = raw
    .prepare("SELECT account_user_id FROM social_profiles WHERE id='fixture_me'")
    .get().account_user_id;
  const signedIn = { accountUserId: account, email: "social@tngo.test", displayName: "Member" };
  let user = null;
  let uploads = 0;
  const deps = {
    getD1: () => db,
    getCustomerContext: () => ({ user, db }),
    env: {
      MUX_TOKEN_ID: "fixture",
      MUX_TOKEN_SECRET: "fixture",
      TNGO_MEDIA_SOURCE_SIGNING_SECRET: "fixture-source-signing-secret-at-least-32",
    },
    muxSigningKey: () => ({}),
    getMediaBucket: () => ({
      async put() {
        uploads++;
      },
    }),
    fetch: async (url, options) => {
      assert.equal(url, "https://api.mux.com/video/v1/assets");
      assert.equal(options.method, "POST");
      return Response.json({ data: { id: "fixtureAsset123" } });
    },
  };
  const route = await loadD1Module("app/api/social/[...path]/route.ts", deps);
  const gate = await loadD1Module("worker/access-gate.ts", deps);
  async function worker(enforced) {
    const { default: entry } = await loadD1Module("worker/index.ts", {
      PAYWALL_ENFORCED: enforced,
      handleCustomerAuthentication: (_request, _env, next) => next(),
      ...gate,
      handler: {
        fetch(request) {
          const path = new URL(request.url).pathname.slice("/api/social/".length).split("/");
          return route.POST(request, { params: Promise.resolve({ path }) });
        },
      },
    });
    return entry;
  }
  const enabled = await worker(true);
  const disabled = await worker(false);
  const origin = "https://tngo.tv";
  function post(entry, path, body, requestOrigin = origin) {
    return entry.fetch(
      new Request(origin + "/api/social/" + path, {
        method: "POST",
        headers: {
          origin: requestOrigin,
          "content-type": body instanceof Uint8Array ? "video/mp4" : "application/json",
        },
        body: body instanceof Uint8Array ? body : JSON.stringify(body),
      }),
      { DB: db },
      {},
    );
  }
  const actions = [
    [
      "flares",
      {
        status: "published",
        caption: "Published",
        images: [{ id: "attached_image", alt: "" }],
        tags: [],
      },
    ],
    ["comments", { targetType: "flare", targetId: "fixture_flare_1", body: "Comment" }],
    [
      "comments",
      {
        targetType: "flare",
        targetId: "fixture_flare_1",
        parentId: "fixture_comment_1",
        body: "Reply",
      },
    ],
    ["messages/fixture_peer", { id: crypto.randomUUID(), body: "Message" }],
    ["profiles/fixture_p2/follow", { on: true }],
    ["stories", storyMp4Fixture()],
    ["stories/ready_story/publish", { caption: "Published Story" }],
  ];
  async function checkDenied(code, status = 403) {
    const before = raw.prepare("SELECT total_changes() AS n").get().n;
    for (const [path, body] of actions) {
      const response = await post(enabled, path, body);
      assert.equal(response.status, status, path);
      assert.deepEqual(await response.json(), { error: code }, path);
    }
    assert.equal(uploads, 0);
    assert.equal(raw.prepare("SELECT total_changes() AS n").get().n, before);
  }
  await checkDenied("AUTHENTICATION_REQUIRED", 401);
  user = signedIn;
  await checkDenied("MEMBERSHIP_REQUIRED");
  assert.equal((await post(disabled, "comments", actions[1][1])).status, 200);
  raw
    .prepare(
      "INSERT INTO memberships VALUES(?,'active','2099-01-01',0,'customer','subscription',0,1)",
    )
    .run(account);
  await checkDenied("VERIFICATION_REQUIRED");
  raw
    .prepare(
      "INSERT INTO community_member_profiles(account_user_id,display_name,created_at,updated_at) VALUES(?,'Member',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
    )
    .run(account);
  raw
    .prepare(
      "INSERT INTO community_verifications(account_user_id,status,version,requested_at,reviewed_at,reviewer_account_id,method,evidence_reference,expires_at) VALUES(?,'approved',1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'reviewer','assisted_identity_review','fixture','2099-01-01')",
    )
    .run(account);
  assert.equal(
    (await post(enabled, "comments", actions[1][1], "https://other.invalid")).status,
    403,
  );
  for (const [path, body] of actions) {
    const before = raw.prepare("SELECT total_changes() AS n").get().n;
    const response = await post(enabled, path, body);
    if (path.startsWith("messages/")) {
      assert.equal(response.status, 503, path);
      assert.deepEqual(await response.json(), {
        error: "PRIVATE_MESSAGING_UNAVAILABLE",
        status: "unavailable",
        e2ee: false,
      });
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      assert.equal(raw.prepare("SELECT total_changes() AS n").get().n, before);
    } else {
      assert.equal(response.status, 200, path + ": " + (await response.text()));
    }
  }
  assert.equal(uploads, 1);
  assert.equal(
    raw.prepare("SELECT status FROM social_stories WHERE id='ready_story'").get().status,
    "published",
  );
});
