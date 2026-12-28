import test from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { load } from "./helpers/studios-fixture.mjs";
import { socialFixture } from "./helpers/social-fixture.mjs";
import { storyEditDeps } from "./support/story-edit-deps.mjs";
async function setup() {
  const f = await socialFixture();
  const db = f.db;
  for (const file of [
    "0103_member_accounts",
    "0105_account_profile_preferences",
    "0106_account_social_preferences",
  ])
    f.raw.exec(await readFile("drizzle/" + file + ".sql", "utf8"));
  const prefs = await load("lib/server/account-preferences.ts");
  const service = await load("lib/server/social-community.ts", {
    ...prefs,
    ...f.domain,
    ...f.service,
    getD1: () => db,
  });
  return { ...f, community: service, db, prefs };
}
test("Threaded comments enforce parent target, author ownership and bidirectional blocks", async () => {
  const f = await setup();
  try {
    const [a, b, c] = f.profiles.map((p) => p.id),
      flare = await f.create(a),
      other = await f.create(a);
    const parent = await f.community.addSocialComment(b, {
      targetType: "flare",
      targetId: flare.id,
      body: "Comment",
    });
    const reply = await f.community.addSocialComment(c, {
      targetType: "flare",
      targetId: flare.id,
      parentId: parent.id,
      body: "Reply",
    });
    assert.equal(
      (await f.community.listSocialComments(a, "flare", flare.id)).find((x) => x.id === reply.id)
        .parent_id,
      parent.id,
    );
    await assert.rejects(
      f.community.addSocialComment(c, {
        targetType: "flare",
        targetId: other.id,
        parentId: parent.id,
        body: "Reply",
      }),
      (e) => e.code === "INVALID_THREAD",
    );
    await f.service.blockProfile(a, b, true);
    await assert.rejects(f.community.getSocialComment(a, parent.id), (e) => e.status === 404);
    await assert.rejects(
      f.community.listSocialComments(b, "flare", flare.id),
      (e) => e.status === 404,
    );
  } finally {
    f.raw.close();
  }
});
test("Comment settings, notification preferences and personal exports stay scoped", async () => {
  const f = await setup();
  try {
    const [a, b] = f.profiles.map((p) => p.id),
      flare = await f.create(a),
      notifications = Object.fromEntries(
        ["follow", "hit", "miss", "flip", "comment", "reply"].map((k) => [k, false]),
      );
    await f.community.saveSocialSettings(a, {
      privacy: "public",
      comments: "followers",
      notifications,
    });
    await assert.rejects(
      f.community.addSocialComment(b, { targetType: "flare", targetId: flare.id, body: "Comment" }),
      (e) => e.code === "FOLLOW_REQUIRED",
    );
    await f.service.followProfile(b, a, true);
    await f.community.addSocialComment(b, {
      targetType: "flare",
      targetId: flare.id,
      body: "Comment",
    });
    assert.equal(
      f.raw.prepare("SELECT count(*) n FROM social_notifications WHERE profile_id=?").get(a).n,
      0,
    );
    const exported = await f.community.socialExport(a);
    assert.equal(exported.profile.id, a);
    assert.equal("account_user_id" in exported.profile, false);
    assert.equal(exported.social_comments.length, 0);
    assert.equal(exported.social_flares.length, 1);
  } finally {
    f.raw.close();
  }
});
test("Comment report visibility works beyond the first list page", async () => {
  const f = await setup();
  try {
    const [a, b] = f.profiles.map((p) => p.id),
      flare = await f.create(a);
    const insert = f.raw.prepare(
      "INSERT INTO social_comments(id,profile_id,flare_id,body,created_at,updated_at) VALUES(?,?,?,?,?,?)",
    );
    let last;
    for (let n = 0; n < 410; n++) {
      last = crypto.randomUUID();
      insert.run(
        last,
        a,
        flare.id,
        "Comment",
        new Date(n).toISOString(),
        new Date(n).toISOString(),
      );
    }
    assert.equal((await f.community.getSocialComment(b, last)).id, last);
    const report = await f.community.communityReport(b, {
      targetType: "comment",
      targetId: last,
      reason: "Spam",
      details: "",
    });
    assert.equal(report.status, "Reported");
    assert.equal(f.raw.prepare("SELECT target_id FROM social_reports").get().target_id, last);
  } finally {
    f.raw.close();
  }
});
test("Rebuilt WebM removes metadata while retaining decodable 9:16 video", async (t) => {
  if (spawnSync("ffmpeg", ["-version"]).error) {
    t.skip("ffmpeg unavailable");
    return;
  }
  const folder = await mkdtemp(join(tmpdir(), "social-webm-"));
  try {
    const input = join(folder, "source.webm"),
      output = join(folder, "clean.webm");
    assert.equal(
      spawnSync("ffmpeg", [
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=black:s=90x160:r=10",
        "-t",
        "1",
        "-c:v",
        "libvpx",
        "-metadata",
        "title=PRIVATE_LOCATION",
        "-y",
        input,
      ]).status,
      0,
    );
    const domain = await load("lib/domain/social.ts"),
      { sanitiseStoryWebm } = await load("lib/domain/social-webm.ts", domain);
    const clean = sanitiseStoryWebm(await readFile(input));
    assert.equal(Buffer.from(clean).includes(Buffer.from("PRIVATE_LOCATION")), false);
    await writeFile(output, clean);
    const probe = spawnSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "stream=width,height",
        "-show_entries",
        "format=duration:format_tags",
        "-of",
        "json",
        output,
      ],
      { encoding: "utf8" },
    );
    assert.equal(probe.status, 0);
    const info = JSON.parse(probe.stdout);
    assert.equal(info.streams[0].width * 16, info.streams[0].height * 9);
    assert.equal(info.format.tags, undefined);
    const decoded = spawnSync(
      "ffmpeg",
      ["-hide_banner", "-loglevel", "error", "-xerror", "-i", output, "-f", "null", "-"],
      { encoding: "utf8" },
    );
    assert.equal(decoded.status, 0, decoded.stderr);
    assert.throws(() => sanitiseStoryWebm(Buffer.from("not a video")));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
test("pending issuer deletion contract refuses authentic legacy events, tampering and replay", async () => {
  const secret = Buffer.from("offline webhook signing key"),
    env = { CLERK_WEBHOOK_SECRET: "whsec_" + secret.toString("base64") },
    domain = await load("lib/domain/social.ts"),
    service = await load("lib/server/social-account-deletion.ts", { env, ...domain });
  const body = new TextEncoder().encode('{"type":"user.deleted"}'),
    at = String(Math.floor(Date.now() / 1000)),
    id = "msg_offline",
    key = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, [
      "sign",
    ]),
    sig = Buffer.from(
      await crypto.subtle.sign(
        "HMAC",
        key,
        new TextEncoder().encode(id + "." + at + "." + new TextDecoder().decode(body)),
      ),
    ).toString("base64"),
    headers = new Headers({ "svix-id": id, "svix-timestamp": at, "svix-signature": "v1," + sig });
  assert.equal(service.socialDeletionConfigured(), false);
  await assert.rejects(
    service.verifySocialAccountEvent(body, headers),
    (e) => e.status === 503 && e.message === "ACCOUNT_DELETION_NOT_CONFIGURED",
  );
  await assert.rejects(
    service.verifySocialAccountEvent(new TextEncoder().encode("{}"), headers),
    (e) => e.status === 503 && e.message === "ACCOUNT_DELETION_NOT_CONFIGURED",
  );
  headers.set("svix-timestamp", "1000000000");
  await assert.rejects(
    service.verifySocialAccountEvent(body, headers),
    (e) => e.status === 503 && e.message === "ACCOUNT_DELETION_NOT_CONFIGURED",
  );
});
test("Story publication rejects provider duration/shape violations and visibility honors blocks and expiry", async () => {
  const f = await setup();
  try {
    const [a, b] = f.profiles.map((p) => p.id);
    let asset = {
      status: "ready",
      duration: 61,
      tracks: [{ type: "video", max_width: 720, max_height: 1280 }],
      playback_ids: [{ id: "signedPlayback12345", policy: "signed" }],
    };
    const deleted = [];
    const domain = await load("lib/domain/social.ts");
    const stories = await load("lib/server/social-stories.ts", {
      ...storyEditDeps,
      ...f.service,
      ...domain,
      getD1: () => f.db,
      muxSigningKey: () => ({}),
      signMuxPlaybackToken: async () => "offline-signed-token",
      muxSignedHlsUrl: () => "https://offline.invalid/media",
    });
    const insert = (
      id,
      status = "processing",
      expires = new Date(Date.now() + 86400000).toISOString(),
    ) =>
      f.raw
        .prepare(
          "INSERT INTO social_stories(id,profile_id,object_key,mux_asset_id,playback_id,status,duration,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?)",
        )
        .run(
          id,
          a,
          "private/" + id,
          "asset" + id,
          "signedPlayback" + id,
          status,
          1,
          new Date().toISOString(),
          expires,
        );
    // Inject only the provider boundary; no requests leave this offline test.
    const provider = await load("lib/server/social-stories.ts", {
      ...storyEditDeps,
      ...f.service,
      ...domain,
      getD1: () => f.db,
      env: { MUX_TOKEN_ID: "offline", MUX_TOKEN_SECRET: "offline" },
      fetch: async (url, init) => {
        if (init.method === "DELETE") {
          deleted.push(url);
          return new Response(null, { status: 204 });
        }
        return Response.json({ data: asset });
      },
      muxSigningKey: () => ({}),
      signMuxPlaybackToken: async () => "offline-signed-token",
      muxSignedHlsUrl: () => "https://offline.invalid/media",
    });
    const bad = crypto.randomUUID();
    insert(bad);
    assert.equal((await provider.reconcileStory(a, bad)).status, "error");
    assert.equal(deleted.length, 1);
    asset = {
      ...asset,
      duration: 1,
      tracks: [{ type: "video", max_width: 1280, max_height: 200 }],
    };
    const wide = crypto.randomUUID();
    insert(wide);
    assert.equal((await provider.reconcileStory(a, wide)).status, "error");
    asset = {
      ...asset,
      duration: 12,
      tracks: [{ type: "video", max_width: 1920, max_height: 1080 }],
    };
    const landscape = crypto.randomUUID();
    insert(landscape);
    assert.deepEqual(await provider.reconcileStory(a, landscape), {
      id: landscape,
      status: "draft",
      duration: 12,
      width: 1920,
      height: 1080,
    });
    await assert.rejects(
      provider.publishStory(a, landscape, {
        caption: "",
        visibility: "public",
        edit: { x: 0.5, y: 0.5, zoom: 1, start: 0, end: 12.5 },
      }),
      (e) => e.code === "STORY_EDIT_INVALID",
    );
    await provider.publishStory(a, landscape, {
      caption: "",
      visibility: "public",
      edit: { x: 0, y: 0.5, zoom: 1, start: 2, end: 8 },
    });
    const cropped = (await stories.listSocialStories(b)).find((s) => s.id === landscape);
    assert.equal(cropped.duration, 6);
    assert.equal(cropped.edit.left, 0);
    assert.equal(cropped.edit.height, 1);
    assert.equal(cropped.edit.start, 2);
    f.raw.prepare("DELETE FROM social_stories WHERE id=?").run(landscape);
    asset = { ...asset, duration: 1 };
    asset = { ...asset, tracks: [{ type: "video", max_width: 720, max_height: 1280 }] };
    const good = crypto.randomUUID();
    insert(good);
    assert.equal((await provider.reconcileStory(a, good)).status, "draft");
    await provider.publishStory(a, good, { caption: "", visibility: "public" });
    assert.equal((await stories.listSocialStories(b)).length, 1);
    await f.service.blockProfile(a, b, true);
    assert.equal((await stories.listSocialStories(b)).length, 0);
    await assert.rejects(stories.visibleSocialStory(b, good), (e) => e.status === 404);
    await f.service.blockProfile(a, b, false);
    f.raw
      .prepare("UPDATE social_stories SET expires_at=? WHERE id=?")
      .run(new Date(0).toISOString(), good);
    assert.equal((await stories.listSocialStories(b)).length, 0);
  } finally {
    f.raw.close();
  }
});
test("Story reactions notify enabled owners at the Story destination, respecting preferences and blocks; Bunker stays private", async () => {
  const f = await setup();
  try {
    const [a, b] = f.profiles,
      storyId = crypto.randomUUID();
    f.raw
      .prepare(
        "INSERT INTO social_stories(id,profile_id,object_key,status,duration,created_at,expires_at) VALUES(?,?,?,'published',1,?,?)",
      )
      .run(
        storyId,
        a.id,
        "private/story",
        new Date().toISOString(),
        new Date(Date.now() + 86400000).toISOString(),
      );
    const stories = await load("lib/server/social-stories.ts", {
      ...storyEditDeps,
      ...f.domain,
      ...f.service,
      getD1: () => f.db,
    });
    const http = await load("lib/server/social-http.ts", f.domain);
    const handler = await load("lib/server/social-community.ts", {
      ...f.domain,
      ...f.service,
      ...stories,
      ...http,
      getD1: () => f.db,
      currentSocialProfile: async () => b,
    });
    const react = async (action, on = true) =>
      handler.handleSocialCommunity(
        new Request("https://offline.invalid/api/social/stories/" + storyId + "/reaction", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action, on }),
        }),
        ["stories", storyId, "reaction"],
      );
    assert.equal((await react("hit")).status, 200);
    let notices = f.raw.prepare("SELECT * FROM social_notifications WHERE profile_id=?").all(a.id);
    assert.equal(notices.length, 1);
    assert.equal(notices[0].target_type, "story");
    assert.equal(notices[0].target_id, storyId);
    assert.equal(notices[0].kind, "hit");
    await react("bunker");
    await react("hit", false);
    assert.equal(f.raw.prepare("SELECT count(*) n FROM social_notifications").get().n, 1);
    const disabled = Object.fromEntries(
      ["follow", "hit", "miss", "flip", "comment", "reply"].map((k) => [k, false]),
    );
    await f.community.saveSocialSettings(a.id, {
      privacy: "public",
      comments: "everyone",
      notifications: disabled,
    });
    await react("flip");
    await react("miss");
    assert.equal(f.raw.prepare("SELECT count(*) n FROM social_notifications").get().n, 1);
    await f.community.saveSocialSettings(a.id, {
      privacy: "public",
      comments: "everyone",
      expectedRevision: (await f.prefs.readAccountPreferences(f.db, "account-0")).revision,
      notifications: { ...disabled, flip: true },
    });
    await react("flip", false);
    await react("flip");
    assert.equal(
      f.raw
        .prepare(
          "SELECT count(*) n FROM social_notifications WHERE kind='flip' AND target_type='story'",
        )
        .get().n,
      1,
    );
    await f.service.blockProfile(a.id, b.id, true);
    assert.equal((await react("hit")).status, 404);
    assert.equal(f.raw.prepare("SELECT count(*) n FROM social_notifications").get().n, 2);
  } finally {
    f.raw.close();
  }
});
test("Identical Story Hit and Flip retries preserve one reaction and one notification per insertion", async () => {
  const f = await setup();
  try {
    const [owner, actor] = f.profiles,
      storyId = crypto.randomUUID();
    f.raw
      .prepare(
        "INSERT INTO social_stories(id,profile_id,object_key,status,duration,created_at,expires_at) VALUES(?,?,?,'published',1,?,?)",
      )
      .run(
        storyId,
        owner.id,
        "private/retry",
        new Date().toISOString(),
        new Date(Date.now() + 86400000).toISOString(),
      );
    const stories = await load("lib/server/social-stories.ts", {
        ...storyEditDeps,
        ...f.domain,
        ...f.service,
        getD1: () => f.db,
      }),
      http = await load("lib/server/social-http.ts", f.domain),
      handler = await load("lib/server/social-community.ts", {
        ...f.domain,
        ...f.service,
        ...stories,
        ...http,
        getD1: () => f.db,
        currentSocialProfile: async () => actor,
      });
    const react = async (kind, on = true) => {
      const response = await handler.handleSocialCommunity(
        new Request("https://offline.invalid/api/social/stories/" + storyId + "/reaction", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: kind, on }),
        }),
        ["stories", storyId, "reaction"],
      );
      assert.equal(response.status, 200);
    };
    for (const kind of ["hit", "flip"]) {
      await react(kind);
      await react(kind);
      await react(kind);
      assert.equal(
        f.raw
          .prepare(
            "SELECT count(*) n FROM social_story_reactions WHERE story_id=? AND profile_id=? AND kind=?",
          )
          .get(storyId, actor.id, kind).n,
        1,
      );
      assert.equal(
        f.raw
          .prepare(
            "SELECT count(*) n FROM social_notifications WHERE profile_id=? AND kind=? AND target_type='story' AND target_id=?",
          )
          .get(owner.id, kind, storyId).n,
        1,
      );
      await react(kind, false);
      assert.equal(
        f.raw.prepare("SELECT count(*) n FROM social_notifications WHERE kind=?").get(kind).n,
        1,
      );
      await react(kind);
      assert.equal(
        f.raw.prepare("SELECT count(*) n FROM social_notifications WHERE kind=?").get(kind).n,
        2,
      );
      await react(kind);
      assert.equal(
        f.raw.prepare("SELECT count(*) n FROM social_notifications WHERE kind=?").get(kind).n,
        2,
      );
    }
  } finally {
    f.raw.close();
  }
});

test("the choice about chat alerts is kept, and a page that doesn't know it can still save", async () => {
  const f = await setup();
  try {
    const { id } = f.profiles[0],
      known = Object.fromEntries(
        ["follow", "hit", "miss", "flip", "comment", "reply"].map((k) => [k, true]),
      ),
      save = (notifications) =>
        f.community.saveSocialSettings(id, {
          privacy: "public",
          comments: "everyone",
          notifications,
        }),
      saved = () =>
        JSON.parse(
          f.raw.prepare("SELECT settings_json FROM social_profiles WHERE id=?").get(id)
            .settings_json,
        ).notifications;
    await save({ ...known, message: false });
    assert.equal(saved().message, false);
    await save(known);
    assert.deepEqual(saved(), { ...known, message: false });
  } finally {
    f.raw.close();
  }
});
