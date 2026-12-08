import { videoModel } from "./support/figma-layout-fixture.mjs";
// H5P lesson states and the Course Studio builders' saved H5P content.
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import test from "node:test";
import { quizModel, slideModel } from "./support/figma-layout-fixture.mjs";

const map = JSON.parse(await readFile("tests/fixtures/pages/routes.json", "utf8"));
const pageFor = (route) => Object.values(map.pages).find((page) => page.route === route);

test("every H5P learner state has a check path and a local fixture", async () => {
  for (const [route, states] of [["/academy/learn/[courseId]", 7]]) {
    const page = pageFor(route);
    assert.match(page.fixture, /^tests\/fixtures\/pages\/[\w-]+\.sql$/);
    await access(page.fixture);
    assert.match(page.identity.email, /@tngo\.test$/);
    assert.equal(page.states.length, states);
    for (const state of page.states) {
      assert.match(
        state.checkPath,
        new RegExp(`^${route.replace("[courseId]", "[\\w-]+").replace(/\//g, "\\/")}\\?`),
      );
      for (const step of state.steps ?? [])
        if (step.click) assert.equal(typeof step.click.name, "string");
        else assert.match(step.message.type, /^tngo-lesson-(state|editor-state)$/);
    }
  }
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
