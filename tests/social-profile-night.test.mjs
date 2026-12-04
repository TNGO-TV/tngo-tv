import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./helpers/studios-fixture.mjs";
import { socialFixture } from "./helpers/social-fixture.mjs";
import { storyEditDeps } from "./support/story-edit-deps.mjs";
async function setup() {
  const f = await socialFixture(),
    profiles = await load("lib/server/social-profiles.ts", {
      ...f.domain,
      ...f.service,
      getD1: () => f.db,
    });
  return { ...f, profileService: profiles };
}
function story(f, owner) {
  const id = crypto.randomUUID();
  f.raw
    .prepare(
      "INSERT INTO social_stories(id,profile_id,object_key,status,duration,created_at,expires_at,playback_id) VALUES(?,?,?,'published',1,?,?,?)",
    )
    .run(
      id,
      owner,
      "private/" + id,
      new Date().toISOString(),
      new Date(Date.now() + 86400000).toISOString(),
      "signedPlayback" + id.replaceAll("-", ""),
    );
  return id;
}
test("Profile follower pages are scoped, deterministic and respect blocks across the entire list", async () => {
  const f = await setup();
  try {
    const [a, b] = f.profiles.map((p) => p.id),
      at = new Date().toISOString();
    for (let n = 0; n < 70; n++) {
      const id = "person_" + String(n).padStart(3, "0");
      f.raw
        .prepare(
          "INSERT INTO social_profiles(id,account_user_id,name,created_at,updated_at) VALUES(?,?,?,?,?)",
        )
        .run(id, "account_" + id, "Viewer", at, at);
      f.raw.prepare("INSERT INTO social_follows VALUES(?,?,?)").run(id, a, at);
    }
    await f.service.blockProfile(b, "person_000", true);
    const first = await f.profileService.socialConnections(b, a, "followers"),
      second = await f.profileService.socialConnections(
        b,
        a,
        "followers",
        first.next.name,
        first.next.id,
      );
    assert.equal(first.profiles.length, 48);
    assert.equal(second.profiles.length, 21);
    assert.equal(new Set([...first.profiles, ...second.profiles].map((p) => p.id)).size, 69);
    assert.equal(
      [...first.profiles, ...second.profiles].some((p) => p.id === "person_000"),
      false,
    );
    await f.service.blockProfile(a, b, true);
    await assert.rejects(
      f.profileService.socialConnections(b, a, "followers"),
      (e) => e.status === 404,
    );
  } finally {
    f.raw.close();
  }
});
test("Viewed by pages retain viewers sharing a timestamp; another profile cannot read them", async () => {
  const f = await setup();
  try {
    const [a, b] = f.profiles,
      storyId = story(f, a.id),
      at = new Date().toISOString();
    for (let n = 0; n < 205; n++) {
      const id = "viewer_" + String(n).padStart(3, "0");
      f.raw
        .prepare(
          "INSERT INTO social_profiles(id,account_user_id,name,created_at,updated_at) VALUES(?,?,?,?,?)",
        )
        .run(id, "account_" + id, "Viewer", at, at);
      f.raw.prepare("INSERT INTO social_story_views VALUES(?,?,?)").run(storyId, id, at);
    }
    const stories = await load("lib/server/social-stories.ts", {
        ...storyEditDeps,
        ...f.domain,
        ...f.service,
        getD1: () => f.db,
      }),
      http = await load("lib/server/social-http.ts", f.domain);
    let viewer = a;
    const handler = await load("lib/server/social-community.ts", {
      ...f.domain,
      ...f.service,
      ...stories,
      ...http,
      getD1: () => f.db,
      currentSocialProfile: async () => viewer,
    });
    const get = async (query = "") =>
      handler.handleSocialCommunity(
        new Request("https://offline.invalid/api/social/stories/" + storyId + "/views" + query),
        ["stories", storyId, "views"],
      );
    const first = await (await get()).json(),
      second = await (
        await get(
          "?before=" +
            encodeURIComponent(first.next.before) +
            "&beforeId=" +
            encodeURIComponent(first.next.beforeId),
        )
      ).json();
    assert.equal(first.views.length, 200);
    assert.equal(second.views.length, 5);
    assert.equal(new Set([...first.views, ...second.views].map((p) => p.id)).size, 205);
    viewer = b;
    assert.equal((await get()).status, 404);
  } finally {
    f.raw.close();
  }
});
test("Profile Stories query filters by author before the page limit and rechecks visibility", async () => {
  const f = await setup();
  try {
    const [a, b, c] = f.profiles.map((p) => p.id),
      one = story(f, a);
    story(f, b);
    const service = await load("lib/server/social-stories.ts", {
      ...storyEditDeps,
      ...f.domain,
      ...f.service,
      getD1: () => f.db,
      muxSigningKey: () => ({}),
      signMuxPlaybackToken: async () => "offline",
    });
    assert.deepEqual(
      (await service.listSocialStories(c, "discover", a)).map((s) => s.id),
      [one],
    );
    await f.service.blockProfile(c, a, true);
    assert.equal((await service.listSocialStories(c, "discover", a)).length, 0);
  } finally {
    f.raw.close();
  }
});
test("Notification pages retain equal-timestamp events, filters include replies and reads stay recipient-scoped", async () => {
  const f = await setup();
  try {
    const [a, b, c] = f.profiles,
      at = new Date().toISOString();
    for (let n = 0; n < 105; n++)
      f.raw
        .prepare(
          "INSERT INTO social_notifications(id,profile_id,actor_id,kind,target_id,target_type,created_at) VALUES(?,?,?,?,?,?,?)",
        )
        .run(
          "notice_" + String(n).padStart(3, "0"),
          a.id,
          b.id,
          n % 2 ? "reply" : "comment",
          "target",
          "flare",
          at,
        );
    const http = await load("lib/server/social-http.ts", f.domain);
    let viewer = a;
    const handler = await load("lib/server/social-community.ts", {
      ...f.domain,
      ...f.service,
      ...http,
      getD1: () => f.db,
      currentSocialProfile: async () => viewer,
    });
    const get = async (query = "") =>
      handler.handleSocialCommunity(
        new Request("https://offline.invalid/api/social/notifications?kind=comment" + query),
        ["notifications"],
      );
    const first = await (await get()).json(),
      second = await (
        await get(
          "&before=" +
            encodeURIComponent(first.next.before) +
            "&beforeId=" +
            encodeURIComponent(first.next.beforeId),
        )
      ).json();
    assert.equal(first.notifications.length, 100);
    assert.equal(second.notifications.length, 5);
    assert.equal(
      new Set([...first.notifications, ...second.notifications].map((n) => n.id)).size,
      105,
    );
    viewer = c;
    assert.equal((await (await get()).json()).notifications.length, 0);
    await handler.handleSocialCommunity(
      new Request("https://offline.invalid/api/social/notifications", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: first.notifications[0].id }),
      }),
      ["notifications"],
    );
    assert.equal(
      f.raw
        .prepare("SELECT read_at FROM social_notifications WHERE id=?")
        .get(first.notifications[0].id).read_at,
      null,
    );
  } finally {
    f.raw.close();
  }
});
test("Instructor courses read the native D1 owner and publication scope, without legacy fallback once migrated", async () => {
  const f = await setup();
  try {
    const [a, b] = f.profiles;
    f.raw.prepare("UPDATE social_profiles SET type='instructor' WHERE id=?").run(a.id);
    assert.equal(await f.profileService.nativeSocialCourses(b.id, a.id), null);
    f.raw.exec(
      "CREATE TABLE courses(id TEXT PRIMARY KEY,slug TEXT,title TEXT,cover_key TEXT,price_minor INTEGER,currency TEXT,instructor_user_id TEXT,organization_id TEXT,status TEXT)",
    );
    const insert = f.raw.prepare("INSERT INTO courses VALUES(?,?,?,?,?,?,?,?,?)");
    insert.run(
      "public",
      "public-course",
      "Published course",
      null,
      0,
      "USD",
      "account-0",
      "org_tngo",
      "published",
    );
    insert.run(
      "private",
      "private-course",
      "Private course",
      null,
      0,
      "USD",
      "account-0",
      "org_tngo",
      "draft",
    );
    insert.run(
      "other",
      "other-course",
      "Another instructor",
      null,
      0,
      "USD",
      "account-1",
      "org_tngo",
      "published",
    );
    assert.deepEqual(
      (await f.profileService.nativeSocialCourses(b.id, a.id)).map((c) => c.id),
      ["public"],
    );
    f.raw.prepare("UPDATE courses SET status='archived' WHERE id='public'").run();
    assert.deepEqual(await f.profileService.nativeSocialCourses(b.id, a.id), []);
  } finally {
    f.raw.close();
  }
});
