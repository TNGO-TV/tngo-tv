import assert from "node:assert/strict";
import test from "node:test";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";
test("resume is account scoped, revision bound and compare-and-swap safe", async (t) => {
  const f = await d1Fixture(t);
  await f.learning.enrolD1Free("course", "learner");
  await f.learning.enrolD1Free("course", "other");
  f.raw.exec(
    "UPDATE lessons SET kind='video',duration_seconds=60,mux_asset_id='asset',mux_playback_id='playback'",
  );
  const resume = await loadD1Module("lib/server/academy-d1-resume.ts", {
    ...f.deps,
    ...f.core,
    sha256Hex: f.sha256Hex,
  });
  const initial = await resume.readD1Resume("course", "lesson", "learner");
  assert.equal(initial.positionMs, 0);
  const body = {
    resumeScope: initial.resumeScope,
    mediaRevision: initial.mediaRevision,
    positionMs: 25000,
    expectedVersion: 0,
  };
  const saved = await resume.saveD1Resume("course", "lesson", "learner", body);
  assert.equal(saved.version, 1);
  assert.equal((await resume.saveD1Resume("course", "lesson", "learner", body)).version, 1);
  await assert.rejects(
    () => resume.saveD1Resume("course", "lesson", "learner", { ...body, positionMs: 20000 }),
    /changed/,
  );
  await assert.rejects(() => resume.saveD1Resume("course", "lesson", "other", body), /changed/);
  assert.equal((await resume.readD1Resume("course", "lesson", "other")).positionMs, 0);
  f.raw.exec("UPDATE lessons SET mux_asset_id='replacement'");
  assert.equal((await resume.readD1Resume("course", "lesson", "learner")).positionMs, 0);
  await assert.rejects(
    () => resume.saveD1Resume("course", "lesson", "learner", { ...body, expectedVersion: 1 }),
    /changed/,
  );
});
