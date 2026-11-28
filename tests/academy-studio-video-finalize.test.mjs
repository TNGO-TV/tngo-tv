import assert from "node:assert/strict";
import test from "node:test";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

test("Mux completion saves the intro and its verified media in one course revision", async (t) => {
  const { raw, deps } = await d1Fixture(t);
  class AcademyStudioInputError extends Error {}
  const studio = await loadD1Module("lib/server/academy-d1-studio.ts", {
    ...deps,
    AcademyStudioInputError,
  });
  raw.exec(
    "INSERT INTO lessons(id,course_id,title,kind,sequence,h5p_enabled) VALUES('intro','course','Intro','video',2,1)",
  );
  const { version } = raw.prepare("SELECT version FROM courses WHERE id='course'").get();
  const asset = { duration: 8, id: "local-asset", playbackId: "local-playback" };
  await studio.finishStudioVideoUpload("course", version, "intro", asset, true);
  await assert.rejects(
    studio.finishStudioVideoUpload("course", version, "intro", { ...asset, duration: 10 }, true),
  );
  const row = raw
    .prepare(
      "SELECT duration_seconds,is_intro,h5p_enabled,mux_playback_id FROM lessons WHERE id='intro'",
    )
    .get();
  assert.deepEqual(
    { ...row },
    { duration_seconds: 8, is_intro: 1, h5p_enabled: 0, mux_playback_id: asset.playbackId },
  );
});

test("pending reviews identify the lesson when two lessons share a title", async (t) => {
  const { raw, deps, learning } = await d1Fixture(t);
  const studio = await loadD1Module("lib/server/academy-d1-studio.ts", { ...deps, ...learning });
  raw.exec(
    "INSERT INTO lessons(id,course_id,title,kind,sequence) VALUES('second','course','Lesson','slides',2)",
  );
  const submit = raw.prepare(`INSERT INTO academy_h5p_drafts
    (id,organization_id,course_id,lesson_id,created_by,main_library,submitted_etag,expires_at)
    VALUES(?,'org_tngo','course',?,'instructor','H5P.CoursePresentation','submitted',datetime('now','+1 day'))`);
  submit.run("draft_first", "lesson");
  submit.run("draft_second", "second");
  const course = await studio.studioCourse({ isOwner: true, organizationId: "org_tngo" }, "course");
  assert.deepEqual(Object.fromEntries(course.pendingH5pReviews.map((r) => [r.id, r.lessonId])), {
    draft_first: "lesson",
    draft_second: "second",
  });
});
