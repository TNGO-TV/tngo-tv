import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stageHealthUpdate } from "../scripts/stage-studio-health-update.mjs";
test("reviewed health update is dry by default, preserves old bytes, installs atomically and replays safely", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "tngo-health-update-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const target = join(dir, "health.mjs");
  const candidate = await readFile(
    new URL("../scripts/media-recovery-health.mjs", import.meta.url),
    "utf8",
  );
  const prior = candidate.replace(
    "https://tngo.tv/api/internal/media-recovery",
    "https://tngotv.com/api/internal/media-recovery",
  );
  await writeFile(target, prior);
  assert.equal((await stageHealthUpdate({ target })).changed, false);
  assert.equal(await readFile(target, "utf8"), prior);
  assert.equal((await stageHealthUpdate({ target, apply: true })).changed, true);
  assert.equal(await readFile(target, "utf8"), candidate);
  const backup = (await readdir(dir)).find((x) => x.includes(".before-"));
  assert.equal(await readFile(join(dir, backup), "utf8"), prior);
  assert.equal((await stageHealthUpdate({ target, apply: true })).alreadyCurrent, true);
});
test("reviewed update refuses an unrecognized installed revision without writing", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "tngo-health-update-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const target = join(dir, "health.mjs");
  await writeFile(target, "unreviewed revision");
  await assert.rejects(stageHealthUpdate({ target, apply: true }), /changed since review/);
  assert.deepEqual(await readdir(dir), ["health.mjs"]);
  assert.equal(await readFile(target, "utf8"), "unreviewed revision");
});
