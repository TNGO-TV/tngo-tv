// H5P learner and Course Studio pages render their approved interaction-state frames.
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  FigmaLayoutView,
  layout,
  learnerFrames,
  studioFrames,
} from "./support/figma-layout-fixture.mjs";

const map = JSON.parse(await readFile("docs/figma/page-map.json", "utf8"));
const pageFor = (route) => Object.values(map.pages).find((page) => page.route === route);
const ids = (html) => [...html.matchAll(/data-figma-node="([^"]+)"/g)].map((match) => match[1]);
const visible = (frame) => {
  const hidden = new Set();
  for (const node of frame.nodes)
    if (!node.visible || !node.box || (node.parent && hidden.has(node.parent))) hidden.add(node.id);
  return frame.nodes.filter((node) => !hidden.has(node.id)).map((node) => node.id);
};

test("every H5P state has its three approved frames, a checker path and a local fixture", async () => {
  for (const [route, slug, states] of [
    ["/academy/learn/[courseId]", "academy--learn--_courseId", 7],
    ["/course-studio", "course-studio", 11],
  ]) {
    const page = pageFor(route);
    assert.match(page.fixture, /^docs\/figma\/fixtures\/[\w-]+\.sql$/);
    await access(page.fixture);
    assert.match(page.identity.email, /@tngo\.test$/);
    assert.equal(page.h5pStates.length, states);
    for (const state of page.h5pStates) {
      assert.match(
        state.checkPath,
        new RegExp(`^${route.replace("[courseId]", "[\\w-]+").replace(/\//g, "\\/")}\\?`),
      );
      const same = JSON.stringify(state.frames) === JSON.stringify(page.frames);
      const data = await layout(same ? slug : `${slug}--${state.state.replace(/\W+/g, "-")}`);
      for (const [width, device] of [
        [390, "phone"],
        [1440, "desktop"],
        [1920, "tv"],
      ])
        assert.equal(
          data[device].id,
          state.frames.find((frame) => frame.width === width).node,
          `${state.state} ${device}`,
        );
      for (const step of state.steps ?? [])
        assert.match(step.message.type, /^tngo-lesson-(state|editor-state)$/);
    }
  }
});

test("the learner frame follows the player: quiz, result, save retry and final slide", async () => {
  const { learnerState } = await learnerFrames();
  const idle = { save: "idle", result: null, lastSlide: false };
  assert.equal(learnerState({ lessonType: "video", completed: false }, idle), "video");
  assert.equal(learnerState({ lessonType: "quiz", h5p: true, completed: false }, idle), "quiz");
  assert.equal(
    learnerState(
      { lessonType: "quiz", h5p: true, completed: false },
      { ...idle, save: "saved", result: { passed: true, score: 100, assessed: true } },
    ),
    "quizPassed",
  );
  assert.equal(
    learnerState(
      { lessonType: "quiz", h5p: true, completed: false },
      { ...idle, save: "saved", result: { passed: false, score: 10, assessed: true } },
    ),
    "quizFailed",
  );
  assert.equal(
    learnerState({ lessonType: "quiz", h5p: true, completed: false }, { ...idle, save: "failed" }),
    "resultSaveRetry",
  );
  assert.equal(
    learnerState(
      { lessonType: "slides", h5p: true, completed: false },
      { ...idle, lastSlide: true },
    ),
    "slidesComplete",
  );
  assert.equal(
    learnerState(
      { lessonType: "slides", h5p: true, completed: true },
      { ...idle, lastSlide: true },
    ),
    "slides",
  );
  assert.equal(learnerState({ lessonType: "document", completed: false }, idle), "slides");
});

test("learner frames keep every approved node once and list the whole course", async () => {
  const { learnerBindings, learnerSlot } = await learnerFrames();
  const layouts = await layout("academy--learn--_courseId--learner-quizPassed");
  const lessons = Array.from({ length: 12 }, (_, index) => ({
    id: `l${index}`,
    title: `Lesson ${index}`,
    length: "PDF",
    kind: "document",
    current: index === 3,
    completed: index < 2,
  }));
  const clicks = [];
  const actions = new Proxy(
    {},
    {
      get:
        (_, name) =>
        (...args) =>
          clicks.push([name, ...args]),
    },
  );
  const bindings = learnerBindings(
    layouts,
    {
      courseTitle: "Precision Rifle Fundamentals",
      courseHref: "/academy/courses/precision",
      certificateHref: null,
      progressPercent: 40,
      lessonsDone: 2,
      lessonsTotal: 12,
      lessonTitle: "Safety check",
      lessonCompleted: false,
      canMarkComplete: false,
      time: "0:00",
      hasPrevious: true,
      hasNext: true,
      working: false,
      sections: [
        { id: "s1", title: "Getting started", summary: "2 of 12 lessons · 10 min", lessons },
      ],
      notes: [{ id: "n1", time: "1:05", label: "Safety check", body: "Muzzle first" }],
      tab: "Notes",
      available: { Overview: true, Notes: true },
      result: { passed: true, score: 90, passMark: 80, attemptsRemaining: 2, assessed: true },
      saveMessage: "",
      video: false,
      looping: false,
      slow: false,
      forum: true,
    },
    actions,
    {
      noteInput: React.createElement("textarea", { id: "lesson-note" }),
      panel: null,
      edit: () => React.createElement("button", null, "Edit"),
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(FigmaLayoutView, {
      layouts,
      bindings,
      overlay: {
        nodes: { desktop: learnerSlot(layouts, "desktop") },
        element: React.createElement("iframe", { title: "TNGO interactive lesson" }),
      },
    }),
  );
  const rendered = ids(html);
  assert.equal(new Set(rendered).size, rendered.length, "node ids are unique");
  assert.deepEqual(
    new Set(rendered),
    new Set(visible(layouts.desktop)),
    "every approved node renders",
  );
  for (const lesson of lessons)
    assert.ok(html.includes(`>${lesson.title}<`), `${lesson.title} listed`);
  assert.match(html, />Passed</);
  assert.match(html, /Score 90%/);
  assert.match(html, /Pass mark 80%/);
  assert.match(html, /2 attempts remaining/);
  assert.match(html, /role="progressbar"[^>]*aria-valuenow="40"/);
  assert.match(html, /Muzzle first/);
  assert.match(
    html,
    /figmaBoundOverlay[^>]*hidden/,
    "the result frame has no player slot, so the live player is kept but hidden",
  );
});

test("Course Studio frames follow the editor session and list every lesson", async () => {
  const { studioState, studioEditorBindings, studioSlot } = await studioFrames();
  const idle = { state: "idle", upload: "none", message: "" };
  assert.equal(studioState("slides", idle), "slides");
  assert.equal(studioState("quiz", idle), "quiz");
  assert.equal(studioState("video", idle), "interactiveVideo");
  assert.equal(studioState("slides", { ...idle, upload: "started" }), "imageUpload");
  assert.equal(studioState("slides", { ...idle, state: "conflict" }), "saveConflict");
  assert.equal(studioState("quiz", { ...idle, state: "revoked" }), "ownershipRevoked");
  assert.equal(studioState("slides", { ...idle, state: "closed" }), "sessionClosed");
  assert.equal(studioState("slides", { ...idle, state: "closed" }, "Outline"), "outline");
  assert.equal(studioState(undefined, idle, "Pricing"), "pricing");
  assert.equal(studioState("quiz", idle, "Students"), "students");
  assert.equal(studioState("quiz", idle, "Analytics"), "analytics");
  const layouts = await layout("course-studio--studio-saveConflict");
  const lessons = Array.from({ length: 11 }, (_, index) => ({
    id: `l${index}`,
    title: `Lesson ${index}`,
    kind: ["video", "slides", "quiz", "document"][index % 4],
    length: "PDF",
    free: false,
    sectionId: index < 6 ? "s1" : "s2",
    selected: index === 1,
  }));
  const bindings = studioEditorBindings(
    layouts,
    {
      courseTitle: "Long Range Basics",
      published: false,
      owner: false,
      working: false,
      tab: "Lesson editor",
      firstLessonFree: true,
      signInRequired: false,
      selectedFree: false,
      previewHref: null,
      sections: [
        { id: "s1", title: "Getting started" },
        { id: "s2", title: "On the range" },
      ],
      lessons,
      session: {
        state: "conflict",
        upload: "none",
        message: "The saved lesson changed. Refresh before saving.",
      },
    },
    new Proxy({}, { get: () => () => undefined }),
    {
      intro: React.createElement("input", { type: "file" }),
      addButton: (label, kind) => React.createElement("button", { disabled: !kind }, label),
      row: (lesson) =>
        React.createElement("button", {
          "aria-label": lesson.title,
          "aria-pressed": lesson.selected,
        }),
      inspector: null,
      builders: null,
      sectionTitle: null,
      lessonTitle: null,
      price: null,
      period: null,
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(FigmaLayoutView, {
      layouts,
      bindings,
      overlay: {
        nodes: { desktop: studioSlot(layouts, "desktop", "editor") },
        element: React.createElement("iframe", { title: "TNGO lesson editor" }),
      },
    }),
  );
  const rendered = ids(html);
  assert.equal(new Set(rendered).size, rendered.length);
  assert.deepEqual(new Set(rendered), new Set(visible(layouts.desktop)));
  for (const lesson of lessons)
    assert.ok(html.includes(`>${lesson.title}<`), `${lesson.title} listed`);
  assert.match(html, /The saved lesson changed\. Refresh before saving\./);
  assert.match(html, /·  Long Range Basics/);
  assert.match(html, /data-on="true"/);
  assert.match(html, /data-on="false"/);
  assert.match(html, /<button disabled="">Live session<\/button>/);
  assert.match(html, /<button>Slides<\/button>/);
  assert.match(html, /aria-label="Publish course"[^>]*disabled/);
});

test("Course Studio Outline and Pricing tabs and the set-up page follow their frames", async () => {
  const { studioEditorBindings, studioHomeBindings } = await studioFrames();
  const lessons = Array.from({ length: 9 }, (_, index) => ({
    id: `l${index}`,
    title: `Lesson ${index}`,
    kind: ["video", "slides", "quiz", "document", "download"][index % 5],
    length: "PDF",
    free: false,
    sectionId: index < 4 ? "s1" : "s2",
    selected: index === 2,
  }));
  const view = {
    courseTitle: "Long Range Basics",
    published: false,
    owner: false,
    working: false,
    firstLessonFree: false,
    signInRequired: true,
    selectedFree: false,
    previewHref: null,
    sections: [
      { id: "s1", title: "Getting started" },
      { id: "s2", title: "On the range" },
    ],
    lessons,
    session: { state: "idle", upload: "none", message: "" },
  };
  const elements = {
    intro: React.createElement("input", { type: "file", "aria-label": "Upload intro" }),
    addButton: (label, kind) => React.createElement("button", { disabled: !kind }, label),
    row: (lesson) =>
      React.createElement("button", {
        "aria-label": `Row ${lesson.title}`,
        "aria-pressed": lesson.selected,
      }),
    inspector: null,
    builders: null,
    sectionTitle: React.createElement("input", { "aria-label": "Section title field" }),
    lessonTitle: React.createElement("input", { "aria-label": "Lesson title field" }),
    price: React.createElement("input", { "aria-label": "Price field" }),
    period: React.createElement("select", { "aria-label": "Period field" }),
  };
  for (const [slug, tab] of [
    ["course-studio--studio-outline", "Outline"],
    ["course-studio--studio-pricing", "Pricing"],
  ]) {
    const layouts = await layout(slug);
    const html = renderToStaticMarkup(
      React.createElement(FigmaLayoutView, {
        layouts,
        bindings: studioEditorBindings(
          layouts,
          { ...view, tab },
          new Proxy({}, { get: () => () => undefined }),
          elements,
        ),
      }),
    );
    const rendered = ids(html);
    assert.equal(new Set(rendered).size, rendered.length);
    assert.deepEqual(new Set(rendered), new Set(visible(layouts.desktop)));
    // The active tab is the frame's own; the back arrow leaves the course.
    assert.match(html, new RegExp(`<button[^>]*aria-pressed="true"[^>]*aria-label="${tab}"`));
    assert.match(html, /aria-label="All courses"/);
    // Every lesson is a row of the outline column (and of the Outline tab's list).
    const copies = tab === "Outline" ? 2 : 1;
    for (const lesson of lessons)
      assert.equal(html.split(`aria-label="Row ${lesson.title}"`).length - 1, copies, lesson.title);
    assert.match(html, /aria-label="Row Lesson 2" aria-pressed="true"/);
    assert.match(html, /aria-label="Upload intro"/);
    if (tab === "Outline") {
      assert.match(html, /aria-label="Section title field"/);
      assert.match(html, /aria-label="Lesson title field"/);
      assert.doesNotMatch(html, /Price field/);
    } else {
      assert.match(html, /aria-label="Price field"/);
      assert.match(html, /aria-label="Save price"/);
      assert.doesNotMatch(html, /Section title field|Product|Currency|Enrolment/);
    }
  }
  const home = await layout("course-studio");
  const html = renderToStaticMarkup(
    React.createElement(FigmaLayoutView, {
      layouts: home,
      bindings: studioHomeBindings(
        home,
        { working: false },
        { create: () => undefined },
        { course: React.createElement("select", { "aria-label": "Course field" }) },
      ),
    }),
  );
  assert.match(html, /aria-label="Course field"/);
  assert.match(html, /aria-label="Create course"/);
  assert.doesNotMatch(html, /Save draft|Outline builder|Lesson editor|Pricing &amp; sales/);
});

test("Course Studio Students and Analytics tabs fill their frames with the course's figures", async () => {
  const { studioEditorBindings } = await studioFrames();
  const view = {
    courseTitle: "Long Range Basics",
    published: false,
    owner: false,
    working: false,
    firstLessonFree: false,
    signInRequired: false,
    selectedFree: null,
    previewHref: null,
    sections: [],
    lessons: [],
    session: { state: "idle", upload: "none", message: "" },
  };
  const elements = {
    intro: null,
    addButton: () => null,
    row: () => null,
    inspector: null,
    builders: null,
    sectionTitle: null,
    lessonTitle: null,
    price: null,
    period: React.createElement("select", { "aria-label": "Period field" }),
  };
  const draw = async (slug, tab, extra) => {
    const layouts = await layout(slug);
    const html = renderToStaticMarkup(
      React.createElement(FigmaLayoutView, {
        layouts,
        bindings: studioEditorBindings(
          layouts,
          { ...view, tab, ...extra },
          new Proxy({}, { get: () => () => undefined }),
          elements,
        ),
      }),
    );
    const rendered = ids(html);
    assert.equal(new Set(rendered).size, rendered.length);
    assert.deepEqual(new Set(rendered), new Set(visible(layouts.desktop)));
    return html;
  };
  // With no learners, the frame's own placeholder rows stay.
  assert.match(
    await draw("course-studio--studio-students", "Students", { students: [] }),
    />Learner name</,
  );
  const students = Array.from({ length: 8 }, (_, index) => ({
    id: `e${index}`,
    name: index === 7 ? null : `Learner ${index}`,
    completion: index * 10,
    lessonsComplete: index,
    lessonsTotal: 9,
  }));
  const roster = await draw("course-studio--studio-students", "Students", { students });
  for (const student of students.slice(0, 7)) assert.match(roster, new RegExp(`>${student.name}<`));
  assert.match(roster, />Name not set</);
  assert.match(roster, />Completed · 60%</);
  assert.match(roster, />6 of 9 lessons complete</);
  assert.match(roster, /aria-valuenow="60"/);
  assert.equal(roster.split('aria-label="View progress is not available yet"').length - 1, 8);
  const figures = await draw("course-studio--studio-analytics", "Analytics", {
    analytics: {
      revenue: 123450,
      refunds: 0,
      enrolments: 12,
      activeStudents: 30,
      averageRating: null,
      introViews: 200,
      freeLessonViews: 50,
      purchases: 0,
      lessons: [
        { id: "a", title: "Reading the wind", viewed: 40, completed: 30, passRate: null },
        { id: "b", title: "Wind check", viewed: 20, completed: 20, passRate: 87.4 },
      ],
    },
  });
  for (const text of [
    "Revenue · $1,234.50",
    "Enrolments · 12",
    "Active students · 30",
    "Refunds · $0.00",
    "Average rating · –",
    "Intro views · 200",
    "Free lesson views · 50",
    "Purchases · 0",
    "Conversion · 25.0%",
    "Conversion · 0.0%",
    "Drop-off · 25.0%",
    "Drop-off · 0.0%",
    "Pass rate · 87%",
  ])
    assert.ok(figures.includes(`>${text}<`), text);
  assert.match(figures, /aria-label="Period field"/);
  assert.doesNotMatch(figures, /Course outline/);
});
