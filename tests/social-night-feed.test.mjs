import test from "node:test";
import assert from "node:assert/strict";
import { socialFixture } from "./helpers/social-fixture.mjs";
test("Feed cursor orders identical timestamps without dropping the remainder", async () => {
  const f = await socialFixture();
  try {
    const [a, b] = f.profiles.map((p) => p.id);
    for (let n = 0; n < 30; n++) {
      f.raw.prepare("DELETE FROM social_rate_limits").run();
      const flare = await f.create(a);
      f.raw
        .prepare("UPDATE social_flares SET created_at=? WHERE id=?")
        .run("2026-10-26T00:00:00.000Z", flare.id);
    }
    const first = await f.service.listSocialFlares(b),
      last = first.at(-1),
      second = await f.service.listSocialFlares(b, { before: last.created_at, beforeId: last.id });
    assert.equal(first.length, 24);
    assert.equal(second.length, 6);
    assert.equal(new Set([...first, ...second].map((x) => x.id)).size, 30);
    assert.deepEqual(
      [...first, ...second].map((x) => x.id),
      [...first, ...second]
        .map((x) => x.id)
        .sort()
        .reverse(),
    );
  } finally {
    f.raw.close();
  }
});
test("Repeated Flare reactions notify once per new reaction; Bunker never notifies", async () => {
  const f = await socialFixture();
  try {
    const [a, b] = f.profiles.map((p) => p.id),
      flare = await f.create(a);
    for (const action of ["hit", "flip", "bunker"]) {
      await f.service.reactToFlare(b, flare.id, action, true);
      await f.service.reactToFlare(b, flare.id, action, true);
    }
    assert.equal(f.raw.prepare("SELECT count(*) n FROM social_notifications").get().n, 2);
    await f.service.reactToFlare(b, flare.id, "miss", true);
    assert.equal(f.raw.prepare("SELECT count(*) n FROM social_notifications").get().n, 3);
  } finally {
    f.raw.close();
  }
});
