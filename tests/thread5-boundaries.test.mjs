import { loadD1Module } from "./support/academy-d1-fixture.mjs";
import { existsSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { socialFixture } from "./helpers/social-fixture.mjs";
import { load } from "./helpers/studios-fixture.mjs";
test("Discover ordering is deterministic, Following stays scoped and drafts stay private", async () => {
  const f = await socialFixture();
  try {
    const [a, b, c] = f.profiles.map((p) => p.id),
      one = await f.create(a),
      two = await f.create(b),
      draft = await f.create(a, { status: "draft" });
    f.raw
      .prepare("UPDATE social_flares SET created_at=? WHERE id IN (?,?)")
      .run("2026-10-26T00:00:00.000Z", one.id, two.id);
    assert.deepEqual(
      (await f.service.listSocialFlares(c)).map((p) => p.id),
      [one.id, two.id].sort().reverse(),
    );
    await f.service.followProfile(c, a, true);
    assert.deepEqual(
      (await f.service.listSocialFlares(c, { mode: "following" })).map((p) => p.id),
      [one.id],
    );
    await assert.rejects(f.service.getSocialFlare(c, draft.id), (e) => e.status === 404);
  } finally {
    f.raw.close();
  }
});
test("Report persists into the owner queue and removal revokes the reported Flare", async () => {
  const f = await socialFixture();
  try {
    const [a, b] = f.profiles.map((p) => p.id),
      flare = await f.create(a),
      report = await f.service.reportSocial(b, {
        targetType: "flare",
        targetId: flare.id,
        reason: "Spam",
        details: "",
      }),
      http = await load("lib/server/social-http.ts", f.domain);
    let owner = true;
    const moderation = existsSync("lib/server/social-moderation.ts")
      ? await load("lib/server/social-moderation.ts", {
          ...f.domain,
          ...f.service,
          getD1: () => f.db,
        })
      : {};
    const route = await loadD1Module("app/api/social/[...path]/route.ts", {
        ...f.domain,
        ...f.service,
        ...http,
        ...moderation,
        getD1: () => f.db,
        requireStudioOwner: async () =>
          owner ? { actor: "owner" } : { response: new Response(null, { status: 403 }) },
      }),
      context = { params: Promise.resolve({ path: ["moderation", report.id] }) };
    owner = false;
    assert.equal(
      (await route.GET(new Request("https://offline.invalid/api/social/moderation"), context))
        .status,
      403,
    );
    assert.equal(
      f.raw.prepare("SELECT status FROM social_reports WHERE id=?").get(report.id).status,
      "pending",
    );
    owner = true;
    const queue = await route.GET(
      new Request("https://offline.invalid/api/social/moderation"),
      context,
    );
    assert.equal((await queue.json()).reports[0].id, report.id);
    const removed = await route.POST(
      new Request("https://offline.invalid/api/social/moderation/" + report.id, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "remove" }),
      }),
      context,
    );
    assert.equal(removed.status, 200);
    await assert.rejects(f.service.getSocialFlare(b, flare.id), (e) => e.status === 404);
  } finally {
    f.raw.close();
  }
});
test("Blocks override follow, Flip and Bunker in both directions after a new follow attempt", async () => {
  const f = await socialFixture();
  try {
    const [a, b, c] = f.profiles.map((p) => p.id),
      flare = await f.create(a);
    await f.service.followProfile(b, a, true);
    await f.service.followProfile(c, b, true);
    await f.service.reactToFlare(b, flare.id, "flip", true);
    await f.service.reactToFlare(b, flare.id, "bunker", true);
    await f.service.blockProfile(a, b, true);
    await assert.rejects(f.service.followProfile(b, a, true), (e) => e.status === 404);
    assert.equal((await f.service.listSocialFlares(b, { mode: "bunker" })).length, 0);
    assert.equal((await f.service.listSocialFlares(c, { mode: "following" })).length, 1);
    await f.service.blockProfile(c, b, true);
    assert.equal((await f.service.listSocialFlares(c, { mode: "following" })).length, 0);
    await assert.rejects(f.service.socialProfile(b, a), (e) => e.status === 404);
    await assert.rejects(f.service.socialProfile(a, b), (e) => e.status === 404);
  } finally {
    f.raw.close();
  }
});
test("Concurrent rate reservations enforce the exact cap without overshoot", async () => {
  const f = await socialFixture();
  try {
    const [a, b] = f.profiles.map((p) => p.id),
      results = await Promise.allSettled(
        Array.from({ length: 20 }, () => f.service.socialLimit(a, "post", 3, 600)),
      );
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 3);
    assert.ok(results.filter((r) => r.status === "rejected").every((r) => r.reason.status === 429));
    assert.equal(
      f.raw
        .prepare("SELECT count FROM social_rate_limits WHERE profile_id=? AND action='post'")
        .get(a).count,
      3,
    );
    await f.service.socialLimit(b, "post", 3, 600);
  } finally {
    f.raw.close();
  }
});
