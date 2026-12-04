import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createVerify } from "node:crypto";
import { load } from "./helpers/studios-fixture.mjs";
import { socialFixture } from "./helpers/social-fixture.mjs";
import { storyEditDeps } from "./support/story-edit-deps.mjs";

test("Story playback and poster keep 120-second signed lifetimes with the shared Watch signer", async () => {
  const f = await socialFixture();
  try {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const mux = await load("lib/server/mux-playback.ts", {
      env: {
        MUX_SIGNING_KEY_ID: "FixtureSigningKey012345",
        MUX_SIGNING_PRIVATE_KEY: privateKey
          .export({ type: "pkcs8", format: "der" })
          .toString("base64"),
      },
    });
    const playbackId = "FixturePlayback0123456789";
    const storyId = crypto.randomUUID();
    const [author, viewer] = f.profiles;
    f.raw
      .prepare(
        "INSERT INTO social_stories(id,profile_id,object_key,playback_id,status,duration,created_at,expires_at) VALUES(?,?,?,?,'published',1,?,?)",
      )
      .run(
        storyId,
        author.id,
        "private/story",
        playbackId,
        new Date().toISOString(),
        new Date(Date.now() + 86400000).toISOString(),
      );
    const stories = await load("lib/server/social-stories.ts", {
      ...storyEditDeps,
      ...f.domain,
      ...f.service,
      ...mux,
      getD1: () => f.db,
      fetch: () => {
        throw new Error("No provider requests allowed in this local regression");
      },
    });
    const before = Math.floor(Date.now() / 1000);
    const result = await stories.playSocialStory(viewer.id, storyId);
    const after = Math.floor(Date.now() / 1000);
    for (const [url, audience] of [
      [result.poster, "t"],
      [result.url, "v"],
    ]) {
      const [header, payload, signature] = new URL(url).searchParams.get("token").split(".");
      const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
      assert.equal(claims.sub, playbackId);
      assert.equal(claims.aud, audience);
      assert.ok(
        claims.exp >= before + 120 && claims.exp <= after + 120,
        "Story token must expire in 120 seconds",
      );
      assert.equal(claims.width, undefined);
      assert.equal(claims.fit_mode, undefined);
      const verify = createVerify("RSA-SHA256");
      verify.update(`${header}.${payload}`);
      assert.equal(verify.verify(publicKey, Buffer.from(signature, "base64url")), true);
    }
    assert.equal(
      f.raw
        .prepare("SELECT COUNT(*) n FROM social_story_views WHERE story_id=? AND profile_id=?")
        .get(storyId, viewer.id).n,
      1,
    );
  } finally {
    f.raw.close();
  }
});
