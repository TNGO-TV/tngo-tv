import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { academyBindings, bind, layout, load } from "./support/figma-layout-fixture.mjs";

const frames = await layout("academy--courses--_slug");
const formatters = await load("app/academy/academy-components.tsx");
const Link = ({ href, children }) => React.createElement("a", { href }, children);
const base = {
  id: "journal",
  slug: "journal",
  title: "Keeping a journal",
  academyChannelSlug: "writing",
  description: "",
  shortDescription: "",
  outcomes: [],
  modules: [],
  lessonCount: 0,
  estimatedDurationMinutes: 90,
  downloadCount: 0,
  level: "",
  accessModel: "free",
};
const lessons = [
  { id: "film", title: "Introduction", lessonType: "video", durationMs: 600000, position: 1 },
  { id: "film2", title: "Practice", lessonType: "video", durationMs: 1200000, position: 2 },
  { id: "quiz", title: "Review", lessonType: "quiz", durationMs: 3600000, position: 3 },
];
for (const [device, width] of [
  ["phone", 390],
  ["desktop", 1440],
  ["tv", 1920],
]) {
  test(`course purchase card renders published values and approved empty slots at ${width}`, async () => {
    const { FigmaLayoutView } = await load("app/figma-layouts/figma-layout-view.tsx", {
      Link,
      PublicAnchor: Link,
      useViewport: () => ({ device, width }),
    });
    let course;
    const { default: Page } = await load("app/academy/courses/[slug]/page.tsx", {
      ...(await academyBindings()),
      ...bind,
      ...formatters,
      FigmaLayoutView,
      data: frames,
      Link,
      getPublishedAcademyCourse: async () => course,
      getCustomerUser: async () => null,
      listPublishedAcademyCourses: async () => [],
      academyChannelBySlug: () => null,
      formatCoursePrice: () => null,
      AcademyCoursePaywall: () => null,
      ExpandCourseSections: () => null,
    });
    const render = async () =>
      renderToStaticMarkup(await Page({ params: Promise.resolve({ slug: base.slug }) }));
    course = {
      ...base,
      lessonCount: 7,
      downloadCount: 2,
      modules: [{ id: "outline", title: "Outline", position: 1, lessons }],
    };
    const full = await render();
    for (const value of [
      "7 lessons",
      "30 min of video",
      "2 downloads",
      "1 quiz",
      "Phone, laptop and TV",
      "Certificate on completion",
    ])
      assert.ok(full.includes(">" + value + "<"), value);
    assert.doesNotMatch(
      full,
      />(Lessons · total_slides|Hours of video · total_time|Downloads · resources|Quizzes · nbr_quiz)</,
    );
    course = base;
    const empty = await render();
    for (const value of [
      "Lessons · total_slides",
      "Hours of video · total_time",
      "Downloads · resources",
      "Quizzes · nbr_quiz",
    ])
      assert.ok(empty.includes(">" + value + "<"), value);
    course = {
      ...base,
      lessonCount: 1,
      modules: [
        {
          id: "m",
          title: "Incomplete runtime",
          position: 0,
          lessons: [lessons[0], { ...lessons[1], durationMs: null }],
        },
      ],
    };
    assert.match(await render(), />Hours of video · total_time</);
  });
}

test("download count includes published lesson attachments and downloadable lessons with files", async (t) => {
  const { d1Fixture } = await import("./support/academy-d1-fixture.mjs");
  const { raw, core } = await d1Fixture(t);
  raw.exec(`
    INSERT INTO lessons(id,course_id,title,kind,sequence,status,file_key)
      VALUES ('handout','course','Handout','download',2,'published','private/handout.pdf'),
             ('draft','course','Draft','download',3,'draft','private/draft.pdf'),
             ('empty','course','Empty','download',4,'published',NULL);
    INSERT INTO lesson_resources(id,lesson_id,title,file_key,content_type)
      VALUES ('notes','lesson','Notes','private/notes.pdf','application/pdf'),
             ('draft-notes','draft','Draft notes','private/draft-notes.pdf','application/pdf');
  `);
  const detail = await core.getD1PublishedCourse("course", "id");
  assert.equal(detail.downloadCount, 2);
  assert.doesNotMatch(JSON.stringify(detail), /private\//);
});
