import assert from "node:assert/strict";
import test from "node:test";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

test("publication controls course visibility in the catalogue, course detail and instructor profile", async (t) => {
  const { raw, core, deps } = await d1Fixture(t);
  const title = "Ballistics test day";
  const slug = "ballistics-test-day";
  raw.prepare("UPDATE courses SET title=?, slug=? WHERE id=?").run(title, slug, "course");
  raw
    .prepare(
      `INSERT INTO social_profiles (id, account_user_id, type, name, created_at, updated_at)
    VALUES (?, ?, 'instructor', ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
    )
    .run("profile", "instructor", "Instructor");

  const domain = await loadD1Module("lib/domain/social.ts");
  const { socialProfile } = await loadD1Module("lib/server/social.ts", {
    ...deps,
    SocialError: domain.SocialError,
  });
  const { nativeSocialCourses } = await loadD1Module("lib/server/social-profiles.ts", {
    ...deps,
    socialProfile,
  });

  assert.ok(
    (await core.listD1PublishedCourses()).some(
      (course) => course.slug === slug && course.title === title,
    ),
  );
  assert.equal((await core.getD1PublishedCourse(slug))?.title, title);
  assert.deepEqual(
    (await nativeSocialCourses("viewer", "profile")).map((course) => course.title),
    [title],
  );

  raw.prepare("UPDATE courses SET status=? WHERE id=?").run("draft", "course");
  assert.ok(!(await core.listD1PublishedCourses()).some((course) => course.slug === slug));
  assert.equal(await core.getD1PublishedCourse(slug), null);
  assert.deepEqual(await nativeSocialCourses("viewer", "profile"), []);
});
