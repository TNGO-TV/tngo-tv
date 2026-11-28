import assert from "node:assert/strict";
import test from "node:test";
import { createAcademyAdapter } from "../lib/server/d1-academy-adapter/index.js";
test("D1 adapter preserves the publication-reader interface", async () => {
  const course = { id: "course", slug: "course", title: "Course" };
  const adapter = createAcademyAdapter({
    nativeCourses: {
      listPublishedAcademyCourses: async (slug) => (slug === "absent" ? [] : [course]),
      getPublishedAcademyCourse: async (value) => (value === "absent" ? null : course),
    },
  });
  assert.deepEqual(await adapter.listPublishedCourses(), [{ course }]);
  assert.equal((await adapter.getPublishedCourse({ value: "course" })).course, course);
  assert.equal(await adapter.getPublishedCourse({ value: "absent" }), null);
  assert.deepEqual(await adapter.listPublishedCourses({ channelSlug: "absent" }), []);
  await assert.rejects(() => adapter.getPublishedCourse({ value: "course", lookup: "title" }));
});
