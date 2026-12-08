import { videoModel } from "./support/figma-layout-fixture.mjs";
// H5P learner and Course Studio pages render their approved interaction-state frames.
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  FigmaLayoutView,
  frameSiteChrome,
  layout,
  learnerFrames,
  quizModel,
  slideModel,
  studioFrames,
} from "./support/figma-layout-fixture.mjs";

const map = JSON.parse(await readFile("docs/figma/page-map.json", "utf8"));
const pageFor = (route) => Object.values(map.pages).find((page) => page.route === route);
const ids = (html) => [...html.matchAll(/data-figma-node="([^"]+)"/g)].map((match) => match[1]);
// The site header replaces each frame's drawn header and phone bar (frameSiteChrome).
const visible = (frame) => {
  const hidden = new Set(frameSiteChrome(frame).hidden);
  for (const node of frame.nodes)
    if (
      hidden.has(node.id) ||
      !node.visible ||
      !node.box ||
      (node.parent && hidden.has(node.parent))
    )
      hidden.add(node.id);
  return frame.nodes.filter((node) => !hidden.has(node.id)).map((node) => node.id);
};

test("every H5P state has its three approved frames, a checker path and a local fixture", async () => {
  for (const [route, slug, states] of [
    ["/academy/learn/[courseId]", "academy--learn--_courseId", 7],
    ["/course-studio", "course-studio", 17],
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
        if (step.click) assert.equal(typeof step.click.name, "string");
        else assert.match(step.message.type, /^tngo-lesson-(state|editor-state)$/);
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
  const slide = (layout, imageOpen = false) =>
    studioState("slides", idle, "Lesson editor", { layout, imageOpen });
  assert.equal(slide(null), "slides");
  assert.equal(slide("diagram"), "slides");
  assert.equal(slide("title"), "slidesTitle");
  assert.equal(slide("imageText"), "slidesImageText");
  assert.equal(slide("steps"), "slidesSteps");
  assert.equal(slide("compare"), "slidesCompare");
  assert.equal(slide("compare", true), "imageUpload");
  const quiz = (type) => studioState("quiz", idle, "Lesson editor", null, type);
  assert.equal(quiz(null), "quiz");
  assert.equal(quiz("single"), "quiz");
  assert.equal(quiz("multiple"), "quizMultiple");
  assert.equal(quiz("truefalse"), "quizTrueFalse");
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

test("the slide builder draws each layout's frame, its slides and its slots", async () => {
  const { studioEditorBindings } = await studioFrames();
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
  const view = {
    courseTitle: "Long Range Basics",
    published: false,
    owner: false,
    working: false,
    tab: "Lesson editor",
    firstLessonFree: false,
    signInRequired: false,
    selectedFree: false,
    previewHref: null,
    sections: [],
    lessons: [],
    session: { state: "idle", upload: "none", message: "" },
  };
  const elements = {
    intro: null,
    addButton: () => null,
    row: () => null,
    sectionTitle: null,
    lessonTitle: null,
    price: null,
    period: null,
    slideText: (label, type) =>
      React.createElement("textarea", {
        "aria-label": label,
        placeholder: label,
        "data-size": type.fontSize,
      }),
    imagePicker: React.createElement("input", { type: "file", "aria-label": "Add image" }),
    imageAlt: () => React.createElement("input", { "aria-label": "Alternative text" }),
  };
  const draw = async (slug, slides) => {
    const layouts = await layout(slug);
    const bindings = studioEditorBindings(layouts, { ...view, slides }, actions, elements);
    const html = renderToStaticMarkup(React.createElement(FigmaLayoutView, { layouts, bindings }));
    return { html, layouts, bindings };
  };
  // No slides yet: the frame's own placeholder tiles and canvas stay; + Slide adds one.
  const empty = await draw("course-studio--studio-slides", {
    slides: [],
    layout: null,
    image: null,
    imageOpen: false,
  });
  const rendered = ids(empty.html);
  assert.equal(new Set(rendered).size, rendered.length);
  assert.deepEqual(new Set(rendered), new Set(visible(empty.layouts.desktop)));
  assert.match(empty.html, /aria-label="Add slide"/);
  assert.match(empty.html, />Image 16:9 · 1920×1080</);
  assert.match(empty.html, /aria-label="Video slides are not available yet"[^>]*disabled/);
  for (const name of ["Import PDF / PPTX", "Record voice-over"])
    assert.match(empty.html, new RegExp(`aria-label="${name} is not available yet"[^>]*disabled`));

  const tiles = Array.from({ length: 7 }, (_, index) => ({
    key: `k${index}`,
    selected: index === 6,
  }));
  for (const [slug, layoutName, labels, size] of [
    ["course-studio--studio-slidesTitle", "title", ["Slide title", "Subtitle"], 32],
    ["course-studio--studio-slidesImageText", "imageText", ["Slide title", "Body text"], 24],
    ["course-studio--studio-slidesSteps", "steps", ["Slide title", "One step per line"], 24],
    [
      "course-studio--studio-slidesCompare",
      "compare",
      ["Slide title", "Left column", "Right column"],
      24,
    ],
  ]) {
    const { html } = await draw(slug, {
      slides: tiles,
      layout: layoutName,
      image: null,
      imageOpen: false,
    });
    for (const label of labels) assert.match(html, new RegExp(`aria-label="${label}"`));
    assert.match(
      html,
      new RegExp(`aria-label="Slide title" placeholder="Slide title" data-size="${size}"`),
    );
    // Every slide is listed, the last one selected, then + Slide.
    for (let index = 1; index <= 7; index += 1)
      assert.match(html, new RegExp(`aria-label="Slide ${index}"`));
    assert.match(
      html,
      /aria-label="Slide 7"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*aria-label="Slide 7"/,
    );
    assert.match(html, /aria-label="Add slide"/);
    if (layoutName === "imageText") assert.match(html, /aria-label="Slide image"/);
  }
  // The Diagram layout's image fills the slide; its panel picks the image and its text.
  const diagram = await draw("course-studio--studio-slides", {
    slides: tiles,
    layout: "diagram",
    image: { src: "/api/academy-studio/h5p/d/content/l/images/a.png", alt: "Range card" },
    imageOpen: false,
  });
  assert.match(diagram.html, /src="\/api\/academy-studio\/h5p\/d\/content\/l\/images\/a\.png"/);
  assert.match(diagram.html, /alt="Range card"/);
  const panel = await draw("course-studio--studio-imageUpload", {
    slides: tiles,
    layout: "diagram",
    image: null,
    imageOpen: true,
  });
  assert.match(panel.html, /aria-label="Add image"/);
  assert.match(panel.html, /aria-label="Alternative text"/);
  assert.match(panel.html, /aria-label="Done"/);
});

test("slides save as Course Presentation slides and reload in their layouts", async () => {
  const { blankSlide, withLayout, presentationParams, slidesFrom } = await slideModel();
  const title = {
    ...blankSlide("title"),
    text: { "Slide title": "Zeroing <basics>", Subtitle: "Day 1\nDay 2" },
  };
  const steps = {
    ...blankSlide("steps"),
    text: { "Slide title": "", "One step per line": "Load\n\nAim\nFire" },
  };
  const image = {
    ...blankSlide("imageText"),
    text: { "Slide title": "Sight picture" },
    image: {
      file: { path: "images/a.png#tmp", mime: "image/png", width: 4, height: 3 },
      alt: "Sights",
    },
  };
  const diagram = blankSlide("diagram");
  const compare = {
    ...blankSlide("compare"),
    text: { "Left column": "Bolt", "Right column": "Semi" },
  };
  const kept = {
    key: "x",
    layout: null,
    raw: { elements: [{ action: { library: "H5P.Shape 1.0" } }] },
  };
  const params = presentationParams(
    {
      presentation: { keywordListEnabled: true, slides: [] },
      override: { hideSummarySlide: true },
    },
    [title, steps, image, diagram, compare, kept],
  );
  assert.equal(params.override.hideSummarySlide, true);
  assert.equal(params.presentation.keywordListEnabled, true);
  const [t, s, i, d, c, k] = params.presentation.slides;
  assert.deepEqual(t.keywords, [{ main: "Zeroing <basics>" }]);
  assert.equal(t.elements[0].action.params.text, "<h2>Zeroing &lt;basics&gt;</h2>");
  assert.equal(t.elements[1].action.params.text, "<p>Day 1</p><p>Day 2</p>");
  assert.equal(s.elements[1].action.params.text, "<ol><li>Load</li><li>Aim</li><li>Fire</li></ol>");
  assert.equal(s.elements[0].action.params.text, "");
  assert.equal(i.elements[0].action.library, "H5P.Image 1.1");
  assert.equal(i.elements[0].action.params.alt, "Sights");
  assert.deepEqual(d.elements, []);
  assert.deepEqual(k, kept.raw);
  for (const slide of params.presentation.slides.slice(0, 5))
    for (const element of slide.elements) {
      assert.ok(element.x >= 0 && element.x + element.width <= 100.001);
      assert.ok(element.y >= 0 && element.y + element.height <= 100.001);
    }
  const back = slidesFrom(params);
  assert.deepEqual(
    back.map((slide) => slide.layout),
    ["title", "steps", "imageText", "diagram", "compare", null],
  );
  assert.equal(back[0].text["Slide title"], "Zeroing <basics>");
  assert.equal(back[0].text.Subtitle, "Day 1\nDay 2");
  assert.equal(back[1].text["One step per line"], "Load\nAim\nFire");
  assert.equal(back[2].image.alt, "Sights");
  assert.equal(back[4].text["Left column"], "Bolt");
  assert.deepEqual(back[5].raw, kept.raw);
  // Another layout keeps the title (and the image where it has one).
  const moved = withLayout(image, "diagram");
  assert.deepEqual(moved.text, {});
  assert.equal(moved.image.alt, "Sights");
  assert.deepEqual(withLayout(image, "compare").text, { "Slide title": "Sight picture" });
  assert.equal(withLayout(image, "compare").image, null);
  assert.deepEqual(slidesFrom({}), []);
});

test("the quiz builder draws its questions, the selected question and its answers", async () => {
  const { studioEditorBindings } = await studioFrames();
  const actions = new Proxy({}, { get: () => () => undefined });
  const view = {
    courseTitle: "Long Range Basics",
    published: false,
    owner: false,
    working: false,
    tab: "Lesson editor",
    firstLessonFree: false,
    signInRequired: false,
    selectedFree: false,
    previewHref: null,
    sections: [],
    lessons: [],
    session: { state: "idle", upload: "none", message: "" },
  };
  const elements = {
    intro: null,
    addButton: () => null,
    row: () => null,
    sectionTitle: null,
    lessonTitle: null,
    price: null,
    period: null,
    slideText: () => null,
    imagePicker: null,
    imageAlt: () => null,
    questionText: (type) =>
      React.createElement("textarea", { "aria-label": "Question", "data-size": type.fontSize }),
    answerText: (index) => React.createElement("input", { "aria-label": `Answer ${index + 1}` }),
    passMark: React.createElement("select", { "aria-label": "Pass mark %" }),
    attempts: React.createElement("select", { "aria-label": "Attempts" }),
  };
  const layouts = await layout("course-studio--studio-quiz");
  const draw = (quiz) =>
    renderToStaticMarkup(
      React.createElement(FigmaLayoutView, {
        layouts,
        bindings: studioEditorBindings(layouts, { ...view, quiz }, actions, elements),
      }),
    );
  // No question yet: the frame's own placeholders, with + Question, the pass mark and attempts.
  const empty = draw({ questions: [], current: null, passMark: 80, attempts: 2 });
  const rendered = ids(empty);
  assert.equal(new Set(rendered).size, rendered.length);
  assert.deepEqual(new Set(rendered), new Set(visible(layouts.desktop)));
  assert.match(empty, /aria-label="Add question"/);
  assert.match(empty, />Pass mark · 80%</);
  assert.match(empty, />Attempts · 2</);
  for (const name of ["Tap on image", "Put steps in order", "Video checkpoint", "\\+ Answer"])
    assert.match(empty, new RegExp(`aria-label="${name} is not available yet"[^>]*disabled`));
  assert.match(empty, /aria-label="Single choice"[^>]*disabled/);
  // Three questions, the second selected: a multiple-choice question with two correct answers.
  const questions = ["a", "b", "c"].map((key) => ({ key, selected: key === "b" }));
  const html = draw({
    questions,
    current: {
      type: "multiple",
      answers: [{ correct: true }, { correct: false }, { correct: true }, { correct: false }],
    },
    passMark: 70,
    attempts: 3,
  });
  for (let index = 1; index <= 3; index += 1)
    assert.match(html, new RegExp(`aria-label="Question ${index}"`));
  assert.match(html, /aria-label="Question" data-size="14"/);
  for (let index = 1; index <= 4; index += 1)
    assert.match(html, new RegExp(`aria-label="Answer ${index}"`));
  // The two correct answers are drawn as the frame's correct row (marked pressed).
  for (const [index, pressed] of [
    [1, true],
    [2, false],
    [3, true],
    [4, false],
  ])
    assert.match(
      html,
      new RegExp(
        `aria-pressed="${pressed}"[^>]*aria-label="Answer ${index} is correct"|aria-label="Answer ${index} is correct"[^>]*aria-pressed="${pressed}"`,
      ),
    );
  assert.equal((html.match(/aria-label="Explanation is not available yet"/g) ?? []).length, 2);
  assert.match(
    html,
    /aria-label="Multiple choice"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*aria-label="Multiple choice"/,
  );
});

test("quiz questions save as a Question Set TNGO grades and reload the same", async () => {
  const { blankQuestion, withType, markCorrect, complete, questionSetParams, quizFrom } =
    await quizModel();
  const single = {
    ...blankQuestion("single"),
    text: "Which way does the wind <push>?",
    answers: [
      { text: "Left & down", correct: true },
      { text: "Right", correct: false },
      { text: "", correct: false },
      { text: "", correct: false },
    ],
  };
  const multiple = markCorrect(
    markCorrect({ ...withType(single, "multiple"), text: "Pick two", key: "m-1" }, 1),
    0,
  );
  const tf = markCorrect(
    { ...withType(blankQuestion(), "truefalse"), text: "Wind moves bullets" },
    0,
  );
  const unfinished = { ...blankQuestion("single"), text: "No answers yet" };
  const kept = {
    key: "k",
    type: null,
    raw: { library: "H5P.DragQuestion 1.14", subContentId: "k" },
  };
  assert.equal(complete(unfinished), false);
  const params = questionSetParams(
    { introPage: { showIntroPage: false } },
    { questions: [single, multiple, tf, unfinished, kept], passMark: 80 },
  );
  assert.deepEqual(params.introPage, { showIntroPage: false });
  assert.equal(params.passPercentage, 80);
  assert.equal(params.questions.length, 4);
  const [s, m, t, k] = params.questions;
  assert.equal(s.params.question, "<p>Which way does the wind &lt;push&gt;?</p>");
  assert.deepEqual(
    s.params.answers.map((answer) => [answer.text, answer.correct]),
    [
      ["<div>Left &amp; down</div>", true],
      ["<div>Right</div>", false],
    ],
  );
  assert.deepEqual(s.params.behaviour, { type: "single", singlePoint: true, passPercentage: 100 });
  assert.equal(m.params.behaviour.type, "multi");
  assert.deepEqual(
    m.params.answers.map((answer) => answer.correct),
    [false, true],
  );
  assert.equal(t.library, "H5P.TrueFalse 1.8");
  assert.equal(t.params.correct, "true");
  assert.deepEqual(k, kept.raw);
  assert.equal(s.subContentId, single.key);
  const back = quizFrom(params);
  assert.equal(back.passMark, 80);
  assert.deepEqual(
    back.questions.map((question) => question.type),
    ["single", "multiple", "truefalse", null],
  );
  assert.equal(back.questions[0].text, "Which way does the wind <push>?");
  assert.deepEqual(back.questions[0].answers.slice(0, 2), single.answers.slice(0, 2));
  assert.equal(back.questions[0].answers.length, 4);
  assert.equal(back.questions[0].key, single.key);
  // A single choice keeps one correct answer; true / false has its own two answers.
  const both = markCorrect(markCorrect({ ...multiple, answers: multiple.answers }, 2), 0);
  assert.equal(withType(both, "single").answers.filter((answer) => answer.correct).length, 1);
  assert.deepEqual(
    withType(single, "truefalse").answers.map((answer) => answer.text),
    ["True", "False"],
  );
  assert.deepEqual(quizFrom({}), { questions: [], passMark: null });
});

test("the video builder draws the video's questions on the timeline at their moments", async () => {
  const { studioEditorBindings } = await studioFrames();
  const actions = new Proxy({}, { get: () => () => undefined });
  const view = {
    courseTitle: "Long Range Basics",
    published: false,
    owner: false,
    working: false,
    tab: "Lesson editor",
    firstLessonFree: false,
    signInRequired: false,
    selectedFree: false,
    previewHref: null,
    sections: [],
    lessons: [],
    session: { state: "idle", upload: "none", message: "" },
  };
  const elements = {
    intro: null,
    addButton: () => null,
    row: () => null,
    sectionTitle: null,
    lessonTitle: null,
    price: null,
    period: null,
    slideText: () => null,
    imagePicker: null,
    imageAlt: () => null,
    questionText: () => React.createElement("textarea", { "aria-label": "Question" }),
    answerText: (index) => React.createElement("input", { "aria-label": `Answer ${index + 1}` }),
    passMark: null,
    attempts: null,
    videoUpload: React.createElement("input", {
      key: "upload",
      type: "file",
      "aria-label": "Upload video",
    }),
    video: React.createElement("video", { key: "player", "aria-label": "Lesson video" }),
  };
  const layouts = await layout("course-studio--studio-interactiveVideo");
  const draw = (video) =>
    renderToStaticMarkup(
      React.createElement(FigmaLayoutView, {
        layouts,
        bindings: studioEditorBindings(layouts, { ...view, video }, actions, elements),
      }),
    );
  // No video yet: + Question is off until the lesson's video is ready; the frame stays.
  const quiz = { questions: [], current: null, passMark: null, attempts: null };
  const empty = draw({ video: false, duration: 0, time: 0, questions: [], quiz });
  assert.match(empty, /aria-label="Upload video"/);
  assert.doesNotMatch(empty, /aria-label="Lesson video"/);
  assert.match(empty, /aria-label="Add chapter at the playhead"[^>]*disabled/);
  assert.match(empty, /aria-label="Add hotspot at the playhead"[^>]*disabled/);
  const rendered = ids(empty);
  assert.equal(new Set(rendered).size, rendered.length);
  assert.deepEqual(new Set(rendered), new Set(visible(layouts.desktop)));
  assert.match(empty, /aria-label="Add a question at the playhead"[^>]*disabled/);
  for (const name of ["\\+ Picture-in-picture", "Trim", "Upload captions", "Label", "Source"])
    assert.match(empty, new RegExp(`aria-label="${name} is not available yet"[^>]*disabled`));
  assert.match(empty, /aria-label="Pass mark % is not available yet"[^>]*disabled/);
  // A ten-minute video with two questions, the second selected, the playhead at 5:00.
  const html = draw({
    video: true,
    duration: 600,
    time: 300,
    questions: [
      { key: "a", time: 60, selected: false },
      { key: "b", time: 480, selected: true },
    ],
    quiz: {
      ...quiz,
      current: {
        type: "single",
        answers: [{ correct: true }, { correct: false }, { correct: false }, { correct: false }],
      },
    },
  });
  assert.match(html, /aria-label="Lesson video"/);
  assert.match(html, /aria-label="Add a question at the playhead"(?![^>]*disabled)/);
  assert.match(html, />04:00</);
  assert.match(html, />10:00</);
  assert.match(html, /aria-label="Question at 01:00"/);
  assert.match(html, /aria-label="Question at 08:00"/);
  assert.match(html, /aria-label="Question"/);
  for (let index = 1; index <= 4; index += 1)
    assert.match(html, new RegExp(`aria-label="Answer ${index}"`));
});

test("video questions save as Interactive Video interactions on the lesson's own video", async () => {
  const quiz = await quizModel();
  const { videoParams, videoFrom, nativeVideo } = await videoModel(quiz);
  const question = quiz.markCorrect(
    {
      ...quiz.blankQuestion("single"),
      text: "Which way?",
      answers: [
        { text: "Left", correct: false },
        { text: "Right", correct: false },
        { text: "", correct: false },
        { text: "", correct: false },
      ],
    },
    0,
  );
  const unfinished = quiz.blankQuestion();
  const kept = { duration: { from: 1, to: 2 }, action: { library: "H5P.Text 1.1", params: {} } };
  const params = videoParams(
    {
      interactiveVideo: {
        assets: { bookmarks: [{ time: 5, label: "Kept" }] },
        video: { startScreenOptions: {} },
      },
    },
    {
      lessonId: "lesson_1",
      questions: [
        { key: unfinished.key, time: 2, question: unfinished },
        { key: question.key, time: 30, question },
      ],
      kept: [kept],
    },
  );
  const iv = params.interactiveVideo;
  assert.deepEqual(iv.video.files, [
    { path: nativeVideo("lesson_1"), mime: "application/x-mpegURL" },
  ]);
  assert.deepEqual(iv.video.startScreenOptions, {});
  assert.deepEqual(iv.assets.bookmarks, [{ time: 5, label: "Kept" }]);
  assert.equal(iv.assets.interactions.length, 2);
  assert.deepEqual(iv.assets.interactions[0], kept);
  const [, saved] = iv.assets.interactions;
  assert.deepEqual(saved.duration, { from: 30, to: 30 });
  assert.equal(saved.pause, true);
  assert.equal(saved.action.library, "H5P.MultiChoice 1.16");
  assert.equal(saved.action.subContentId, question.key);
  const back = videoFrom(params, "lesson_1");
  assert.deepEqual(
    back.questions.map((item) => [item.key, item.time]),
    [[question.key, 30]],
  );
  assert.deepEqual(back.kept, [kept]);
  assert.deepEqual(videoFrom({}, "x"), {
    lessonId: "x",
    questions: [],
    kept: [],
    hotspots: [],
    chapters: [],
    otherBookmarks: [],
  });
});

test("editing a saved video answer retains its feedback, metadata and omitted interaction settings", async () => {
  const quiz = await quizModel();
  const { videoFrom, videoParams } = await videoModel(quiz);
  const source = {
    duration: { from: 2, to: 15 },
    action: {
      library: quiz.MULTI_CHOICE,
      subContentId: "legacy",
      metadata: { title: "Hand-written title", license: "CC BY" },
      params: {
        question: "<p><em>Which option?</em></p>",
        behaviour: { type: "single", enableRetry: false },
        answers: [
          {
            text: "<div><strong>First</strong></div>",
            correct: true,
            tipsAndFeedback: { tip: "First tip" },
          },
          {
            text: "<div>Second</div>",
            correct: false,
            tipsAndFeedback: { chosenFeedback: "Second feedback" },
          },
        ],
      },
    },
  };
  const saved = { interactiveVideo: { assets: { interactions: [source] } } };
  const lesson = videoFrom(saved, "v");
  const item = lesson.questions[0];
  item.question = {
    ...item.question,
    answers: item.question.answers.map((a, i) => (i === 1 ? { ...a, text: "Another" } : a)),
  };
  const result = videoParams(saved, lesson).interactiveVideo.assets.interactions;
  const expected = structuredClone(source);
  expected.action.params.answers[1].text = "<div>Another</div>";
  assert.deepEqual(result, [expected]);
});
