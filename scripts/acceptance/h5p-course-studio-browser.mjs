/** Full compiled application, real pinned libraries, disposable native D1/R2.
 * Build the application, then run this script against a fresh local Worker.
 * This deliberately does not claim signed Mux or production acceptance.
 */
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright";
import { startAcademyWorker } from "../../tests/browser/academy-local-worker.mjs";

import {
  clearContentCheck,
  publishClearedCourse,
  saveBuilderField,
} from "../../tests/support/academy-builder-edit.mjs";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fixture = await startAcademyWorker();
const output = resolve(root, process.argv[2] || ".sites-runtime/h5p-browser/report");
await mkdir(output, { recursive: true });
const { origin } = fixture;
const report = {
  releaseId: JSON.parse(await readFile(resolve(root, "lib/server/h5p/release.json"), "utf8")).id,
  scope:
    "Disposable compiled application; signed local fixture sessions; native D1/R2; real H5P libraries",
  actions: [],
  errors: [],
  status: "RUNNING",
  open: ["Live signed-Mux playback", "Exact Figma comparison"],
};
const browser = await chromium.launch({
  executablePath: process.env.TNGO_CHROMIUM_EXECUTABLE || "/usr/bin/chromium",
  headless: true,
});
function withDb(action) {
  const db = new DatabaseSync(fixture.databasePath);
  db.exec("PRAGMA busy_timeout=10000;PRAGMA foreign_keys=ON");
  try {
    return action(db);
  } finally {
    db.close();
  }
}
async function actor(name) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: "block",
  });
  context.setDefaultTimeout(30_000);
  await fixture.configureContext(context, name);
  context.on("page", (page) => page.on("pageerror", (error) => report.errors.push(error.message)));
  return context;
}
async function studio(context, lesson = "slides") {
  const page = await context.newPage();
  // ?lesson= opens the lesson in Course Studio's lesson editor frame.
  await page.goto(origin + "/course-studio?course=course&lesson=" + lesson, {
    waitUntil: "domcontentloaded",
  });
  return page;
}
const button = (page, name) => page.getByRole("button", { name, exact: true });
const field = (page, name) => page.getByLabel(name, { exact: true });
async function learner(lesson) {
  const context = await actor("learner"),
    page = await context.newPage();
  await page.goto(origin + "/academy/learn/course?lesson=" + lesson, {
    waitUntil: "domcontentloaded",
  });
  await page.getByRole("button", { name: /^I am 18 or older/ }).click();
  return { context, page, host: page.frameLocator('iframe[title="TNGO interactive lesson"]') };
}
try {
  assert.equal(
    withDb((db) => db.prepare("SELECT count(*) AS n FROM academy_h5p_publications").get().n),
    0,
    "Use a fresh disposable fixture",
  );
  withDb((db) =>
    db.exec(`INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,slug,title,status) VALUES('course','org_tngo','skills-and-training','clerk:user_instructor','course','Course','draft');
    INSERT INTO lessons(id,course_id,title,kind,sequence,is_intro,is_free,duration_seconds) VALUES('intro','course','Intro','video',0,1,1,8);
    INSERT INTO lessons(id,course_id,title,kind,sequence,h5p_enabled) VALUES('slides','course','Slides','slides',1,1),('quiz','course','Quiz','quiz',2,1);`),
  );
  const teacher = await actor("instructor"),
    first = await studio(teacher);
  await button(first, "Outline").click();
  const ready = first.waitForResponse(
    async (r) =>
      r.request().method() === "POST" &&
      new URL(r.url()).pathname.endsWith("/workspace/upload") &&
      (!r.ok() || (await r.json()).ready === true),
    { timeout: 200_000 },
  );
  const [upload] = await Promise.all([
    ready,
    first
      .getByLabel("Upload intro video, 16:9, two minutes or less", { exact: true })
      .setInputFiles(fixture.video),
  ]);
  assert.equal(upload.status(), 200);
  await first.goto(origin + "/course-studio?course=course&lesson=slides");
  await button(first, "Add slide").click();
  await button(first, "Image + text layout").click();
  await button(first, "Slide image").click();
  const [uploaded] = await Promise.all([
    first.waitForResponse(
      (r) => new URL(r.url()).pathname.endsWith("/image") && r.request().method() === "POST",
    ),
    field(first, "Add image").setInputFiles(resolve(root, "public/icons/install-192.png")),
  ]);
  assert.equal(uploaded.status(), 200, await uploaded.text());
  await saveBuilderField(first, "Alternative text", "TNGO logo");
  await first.reload({ waitUntil: "domcontentloaded" });
  const image = first.locator('img[src*="/content/"][src*="/images/"]').first();
  await image.waitFor();
  const retainedImage = await first.request.get(
    new URL(await image.getAttribute("src"), origin).href,
  );
  assert.equal(retainedImage.status(), 200);
  assert.deepEqual(
    await retainedImage.body(),
    await readFile(resolve(root, "public/icons/install-192.png")),
  );
  report.actions.push({ action: "Upload, save and reload project image", status: "PASS" });
  const stale = await studio(teacher);
  await field(stale, "Slide title").waitFor();
  const slidesSave = await saveBuilderField(first, "Slide title", "Updated slide heading");
  await saveBuilderField(stale, "Slide title", "Stale edit", 409);
  await stale.reload({ waitUntil: "domcontentloaded" });
  await field(stale, "Slide title").waitFor();
  assert.equal(await field(stale, "Slide title").inputValue(), "Updated slide heading");
  const quizEditor = await studio(teacher, "quiz");
  await button(quizEditor, "Add question").click();
  await button(quizEditor, "True / false").click();
  const quizSave = await saveBuilderField(
    quizEditor,
    "Question",
    "A journal entry can include a date.",
  );
  const owner = await actor("owner");
  for (const [title, save] of [
    ["Slides", slidesSave],
    ["Quiz", quizSave],
  ]) {
    const review = await studio(owner, title.toLowerCase());
    const check = await clearContentCheck(review, title, save, fixture.databasePath);
    report.actions.push({ action: "Owner clears content check for " + title, ...check });
  }
  await publishClearedCourse(first, origin, "course", fixture.databasePath);
  report.actions.push({ action: "Owning teacher publishes the cleared course", status: 200 });
  withDb((db) =>
    db
      .prepare(
        "INSERT INTO enrolments(id,course_id,account_user_id,source) VALUES('learner_enrolment','course','clerk:user_learner','free')",
      )
      .run(),
  );

  const quiz = await learner("quiz"),
    questions = quiz.host.frameLocator("iframe.h5p-iframe");
  await questions.getByRole("radio", { name: /True$/ }).click();
  await questions.getByRole("button", { name: /^Check the answers/ }).click();
  const [grade] = await Promise.all([
    quiz.page.waitForResponse(
      (response) => response.url().endsWith("/results") && response.request().method() === "POST",
    ),
    questions.getByRole("button", { name: /Finish/i }).click(),
  ]);
  assert.equal(grade.status(), 200);
  assert.equal((await grade.json()).score, 100);
  await quiz.page.waitForFunction(
    () =>
      document
        .querySelector('[role=progressbar][aria-label="Course progress"]')
        ?.getAttribute("aria-valuenow") === "33",
  );
  await quiz.page.screenshot({ path: resolve(output, "quiz-passed.png"), fullPage: true });
  await quiz.context.close();
  const intro = await learner("intro");
  const [watched] = await Promise.all([
    intro.page.waitForResponse(
      (r) => r.url().endsWith("/progress") && r.request().method() === "POST",
    ),
    button(intro.page, "Mark complete").click(),
  ]);
  assert.equal(watched.status(), 200);
  await intro.context.close();
  const slides = await learner("slides");
  const [completion] = await Promise.all([
    slides.page.waitForResponse(
      (response) => response.url().endsWith("/results") && response.request().method() === "POST",
    ),
    slides.page.getByRole("button", { name: "Complete lesson", exact: true }).click(),
  ]);
  assert.equal(completion.status(), 200);
  assert.equal((await completion.json()).score, 100);
  await slides.page.waitForFunction(
    () =>
      document
        .querySelector('[role=progressbar][aria-label="Course progress"]')
        ?.getAttribute("aria-valuenow") === "100",
  );
  await slides.page.screenshot({ path: resolve(output, "slides-completed.png"), fullPage: true });
  await slides.context.close();

  const retry = await learner("quiz"),
    native = retry.host.frameLocator("iframe.h5p-iframe"),
    submissions = [];
  let interrupted = false;
  await retry.page.route("**/h5p/results", (route) => {
    submissions.push(route.request().postDataJSON());
    if (!interrupted) {
      interrupted = true;
      return route.abort("failed");
    }
    return route.continue();
  });
  await native.getByRole("radio", { name: /False$/ }).click();
  await native.getByRole("button", { name: /^Check the answers/ }).click();
  await native.getByRole("button", { name: /Finish/i }).click();
  // The host page draws the save-retry frame and sends the player its retry command.
  await retry.page.getByRole("button", { name: "Retry saving result", exact: true }).waitFor();
  const [retried] = await Promise.all([
    retry.page.waitForResponse(
      (response) => response.url().endsWith("/results") && response.request().method() === "POST",
    ),
    retry.page.getByRole("button", { name: "Retry saving result", exact: true }).click(),
  ]);
  assert.equal(retried.status(), 200);
  assert.equal((await retried.json()).score, 0);
  assert.equal(submissions.length, 2);
  assert.deepEqual(submissions[0], submissions[1]);
  const attempts = withDb((db) =>
    db
      .prepare(
        "SELECT q.lesson_id,a.score,a.passed,a.h5p_submission_id FROM quiz_attempts a JOIN quizzes q ON q.id=a.quiz_id ORDER BY a.created_at,a.id",
      )
      .all(),
  );
  assert.equal(attempts.length, 3);
  report.attempts = attempts;
  report.progress = withDb((db) =>
    db.prepare("SELECT lesson_id,percent FROM lesson_progress ORDER BY lesson_id").all(),
  );
  assert.deepEqual(
    report.progress.map((row) => ({ ...row })),
    [
      { lesson_id: "intro", percent: 100 },
      { lesson_id: "quiz", percent: 100 },
      { lesson_id: "slides", percent: 100 },
    ],
  );
  report.actions.push({
    action: "Real xAPI pass, slide completion, failed attempt and network retry persisted in D1",
    status: "PASS",
    submissions,
  });
  await retry.context.close();
  // Session closure is an authenticated API action in the native builder.
  const close = await quizEditor.request.post(quizSave.url().replace(/\/save$/, "/close"), {
    headers: { origin },
    data: {},
  });
  assert.equal(close.status(), 200, await close.text());
  assert.ok(
    withDb(
      (db) =>
        db
          .prepare(
            "SELECT closed_at FROM academy_h5p_drafts WHERE lesson_id='quiz' AND created_by='clerk:user_instructor'",
          )
          .get().closed_at,
    ),
  );
  withDb((db) =>
    db.prepare("UPDATE courses SET instructor_user_id='replacement' WHERE id='course'").run(),
  );
  try {
    await saveBuilderField(stale, "Slide title", "After access revoked", 403);
  } finally {
    withDb((db) =>
      db
        .prepare("UPDATE courses SET instructor_user_id='clerk:user_instructor' WHERE id='course'")
        .run(),
    );
  }
  assert.equal(report.errors.length, 0, JSON.stringify(report.errors));
  report.status = "PASS FOR DECLARED LOCAL SCOPE";
} catch (error) {
  report.status = "FAIL";
  report.failure = error.stack;
  process.exitCode = 1;
} finally {
  await browser.close();
  await fixture.close();
  await writeFile(resolve(output, "report.json"), JSON.stringify(report, null, 2) + "\n");
}
console.log(
  JSON.stringify({
    status: report.status,
    actions: report.actions.length,
    errors: report.errors,
    failure: report.failure,
    open: report.open,
  }),
);
