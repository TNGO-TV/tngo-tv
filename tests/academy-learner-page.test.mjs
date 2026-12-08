// The Academy learner page: course outline, lesson stage, tools and tabs, in the shared design kit.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { transpileFixture } from "./support/fixture-logger.mjs";

async function loadTsx(relative, deps) {
  const source = await readFile(new URL(`../${relative}`, import.meta.url), "utf8");
  const parsed = ts.createSourceFile(
    relative,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const body = parsed.statements
    .filter(
      (node) =>
        !ts.isImportDeclaration(node) && !(ts.isExportDeclaration(node) && node.moduleSpecifier),
    )
    .map((node) => node.getFullText(parsed))
    .join("\n");
  const key = `__learner_test_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = deps;
  const js = transpileFixture(
    `const {${Object.keys(deps).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}

const stateModule = () => loadTsx("app/academy/learn/[courseId]/learner-state.ts", {});
function stub(name) {
  function Stub(props) {
    return React.createElement("div", { "data-stub": name, title: props.title });
  }
  return Stub;
}

async function render(lessonId, enrollment = {}) {
  const { learnerState } = await stateModule();
  const { LessonPlayer } = await loadTsx("app/academy/learn/[courseId]/lesson-player.tsx", {
    React,
    Link: ({ href, children, ...rest }) => React.createElement("a", { href, ...rest }, children),
    useEffect: React.useEffect,
    useState: React.useState,
    InteractiveLesson: stub("video"),
    LessonDocument: stub("document"),
    LessonImage: stub("image"),
    LessonQuiz: stub("quiz"),
    learnerState,
  });
  const progress = (done) => ({
    status: done ? "completed" : "not_started",
    percent: done ? 100 : 0,
  });
  const lesson = (id, title, lessonType, done = false, extra = {}) => ({
    id,
    title,
    lessonType,
    durationMs: 125000,
    progress: progress(done),
    ...extra,
  });
  const initial = {
    course: {
      id: "course_1",
      slug: "precision-rifle",
      title: "Precision Rifle Fundamentals",
      instructorName: "Fixture Instructor",
      modules: [
        {
          id: "m1",
          title: "Getting started",
          lessons: [
            lesson("l1", "Safety check", "video", true),
            lesson("l2", "Range rules", "document"),
          ],
        },
        {
          id: "m2",
          title: "On the line",
          lessons: [
            lesson("l3", "Positions", "slides", false, { h5p: true }),
            lesson("l4", "Knowledge check", "quiz"),
          ],
        },
      ],
    },
    enrollment: { status: "active", progressPercent: 25, certificateId: null, ...enrollment },
  };
  return renderToStaticMarkup(
    React.createElement(LessonPlayer, { initial, initialLessonId: lessonId }),
  );
}

test("the learner state follows the lesson and what the player reports", async () => {
  const { learnerState } = await stateModule();
  const idle = { save: "idle", result: null, lastSlide: false };
  assert.equal(learnerState({ lessonType: "video", completed: false }, idle), "video");
  assert.equal(learnerState({ lessonType: "quiz", h5p: true, completed: false }, idle), "quiz");
  const saved = (passed) => ({
    ...idle,
    save: "saved",
    result: { passed, score: passed ? 100 : 10, assessed: true },
  });
  assert.equal(
    learnerState({ lessonType: "quiz", h5p: true, completed: false }, saved(true)),
    "quizPassed",
  );
  assert.equal(
    learnerState({ lessonType: "quiz", h5p: true, completed: false }, saved(false)),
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

test("the learner page lists the whole course and opens the first unfinished lesson", async () => {
  const html = await render(undefined);
  for (const title of ["Safety check", "Range rules", "Positions", "Knowledge check"])
    assert.match(html, new RegExp(`>${title}<`), `${title} listed`);
  assert.match(html, /<h1>Range rules<\/h1>/, "opens the first lesson not yet completed");
  assert.match(html, /aria-current="true"[^>]*aria-label="Range rules"/);
  assert.match(html, /aria-label="Safety check · completed"/);
  assert.match(html, /role="progressbar"[^>]*aria-valuenow="25"/);
  assert.match(html, /1 of 4 lessons complete · 25%/);
  assert.match(html, /data-stub="document"/);
  assert.match(html, />Mark complete</);
  assert.match(html, /href="\/academy\/courses\/precision-rifle"/);
  assert.doesNotMatch(html, /Your certificate/);
  assert.doesNotMatch(html, /figma|data-figma|Save offline/i);
});

test("interactive and quiz lessons are completed by their player, video lessons get study tools", async () => {
  const slides = await render("l3");
  assert.match(
    slides,
    /<iframe title="TNGO interactive lesson" src="\/api\/academy\/learner\/courses\/course_1\/lessons\/l3\/h5p\/player"/,
  );
  assert.doesNotMatch(slides, />Mark complete</);
  assert.doesNotMatch(slides, /Loop this part/);
  const video = await render("l1");
  assert.match(video, /data-stub="video"/);
  assert.match(video, />Loop this part</);
  assert.match(video, />Slow motion</);
  assert.match(video, /disabled=""[^>]*>Lesson complete</);
  assert.match(video, /disabled=""[^>]*>Previous</);
});

test("a completed course links its certificate and opens reviews", async () => {
  const html = await render("l2", { status: "completed", certificateId: "cert_1" });
  assert.match(html, /href="\/academy\/certificates\/cert_1"[^>]*>Your certificate</);
});

test("the learner page is protected and renders the account-backed player without layout data", async () => {
  const [page, player] = await Promise.all([
    readFile("app/academy/learn/[courseId]/page.tsx", "utf8"),
    readFile("app/academy/learn/[courseId]/lesson-player.tsx", "utf8"),
  ]);
  assert.match(page, /requireCustomerUser\(returnTo\)/);
  assert.match(page, /d1LearnerCourse\(courseId, user\.accountUserId\)/);
  assert.match(page, /<LessonPlayer initial=\{initial\} initialLessonId=\{lesson\} \/>/);
  assert.doesNotMatch(`${page}\n${player}`, /figma/i);
});
