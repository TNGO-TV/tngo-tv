// After building, run node tests/browser/academy-paid-course.mjs.
// Supply STRIPE_TEST_SECRET_KEY, STRIPE_TEST_PUBLISHABLE_KEY and the
// STRIPE_TEST_WEBHOOK_SECRET for a Stripe test listener forwarding events
// to http://127.0.0.1:4177/api/webhooks/stripe-academy. Requires ffmpeg and Chromium.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

import { startAcademyWorker } from "./academy-local-worker.mjs";

const fixture = await startAcademyWorker();
const { origin } = fixture;
let browser;
const title = "Course " + randomUUID();
let stage = "instructor sign-in";
let database;

async function actor(role) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: "block",
  });
  await fixture.configureContext(context, role);
  // The editor stores its canonical native-video identity in the H5P package.
  // Resolve that identity against this same disposable application for playback.
  // HLS uses XMLHttpRequest. Map the URL before the browser enforces the
  // frame's same-origin policy. The local video endpoint still checks access
  // and issues the signed playback redirect.
  await context.addInitScript((localOrigin) => {
    if (location.origin !== localOrigin && location.href !== "about:blank") return;
    const open = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url, ...options) {
      const source = new URL(url, localOrigin);
      if (
        source.origin === "https://tngo.tv" &&
        /^\/api\/academy\/h5p-video\/[\w-]+$/.test(source.pathname)
      ) {
        url = localOrigin + source.pathname;
      }
      return open.call(this, method, url, ...options);
    };
  }, origin);
  await context.route("https://tngo.tv/**", (route) => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  return page;
}

async function write(page, path, click, timeout = 30_000) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => new URL(r.url()).pathname.endsWith(path) && r.request().method() === "POST",
      { timeout },
    ),
    click(),
  ]);
  assert.ok(response.ok(), stage + " returned HTTP " + response.status());
  return response.json();
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const host = (page) => page.frameLocator('iframe[title="TNGO lesson editor"]');
const widgets = (page) => host(page).frameLocator("iframe.h5p-editor-iframe");
const player = (page) =>
  page.frameLocator('iframe[title="TNGO interactive lesson"]').frameLocator("iframe.h5p-iframe");
const studio = (course, lesson) =>
  origin + "/course-studio?" + new URLSearchParams({ course, lesson });
async function upload(page, label) {
  // The outline renders briefly while the selected editor frame loads.
  const live = page.locator(".figmaBoundOverlay:not([hidden])");
  await live.waitFor();
  const input = (label === "Upload video" ? live : page).getByLabel(label, { exact: true });
  const done = page.waitForResponse(
    async (r) =>
      new URL(r.url()).pathname.endsWith("/workspace/upload") &&
      (!r.ok() || (await r.json()).ready === true),
    { timeout: 200_000 },
  );
  const [response] = await Promise.all([done, input.setInputFiles(fixture.video)]);
  assert.ok(response.ok(), "Video upload returned HTTP " + response.status());
}

try {
  browser = await chromium.launch({
    executablePath: process.env.TNGO_CHROMIUM_EXECUTABLE || "/usr/bin/chromium",
  });
  const teacher = await actor("instructor");
  await teacher.goto(origin + "/course-studio");
  const session = await teacher.request.get(origin + "/api/academy-studio/workspace");
  assert.equal(session.status(), 200, "Local instructor sign-in required");
  database = new DatabaseSync(fixture.databasePath, { readOnly: true });
  stage = "course creation";
  await button(teacher, "Create course").click();
  const dialog = teacher.getByRole("dialog");
  await dialog.getByLabel("Course title").fill(title);
  const created = await write(teacher, "/workspace", () => button(dialog, "Create course").click());
  assert.equal(created.isOwner, false);
  const course = created.channel.id;
  const lessons = {};
  for (const [name, kind] of [
    ["Intro", "video"],
    ["Slides", "slides"],
    ["Quiz", "quiz"],
    ["Interactive video", "video"],
  ]) {
    stage = "add " + name;
    await button(teacher, "Add lesson").click();
    await dialog.getByLabel("Lesson title").fill(name);
    await dialog.getByLabel("Lesson type").selectOption(kind);
    const updated = await write(teacher, "/workspace", () => button(dialog, "Add").click());
    lessons[name] = updated.lessons.find((l) => l.name === name).id;
    await teacher.waitForFunction(
      (value) => document.querySelector('input[aria-label="Lesson title"]')?.value === value,
      name,
    );
  }
  stage = "course pricing";
  await teacher.getByLabel("Price · USD").fill("2.50");
  await write(teacher, "/workspace", () => button(teacher, "Save price").click());

  for (const name of ["Slides", "Quiz", "Intro", "Interactive video"]) {
    stage = "author " + name;
    await teacher.goto(studio(course, lessons[name]));
    if (name === "Intro") {
      await upload(teacher, "Intro video · max 2:00");
      continue;
    }
    if (name === "Interactive video") await upload(teacher, "Upload video");
    const inner = widgets(teacher);
    if (name === "Slides") {
      await inner.getByText("Slide 1 of 1", { exact: true }).waitFor();
      await inner.getByRole("link", { name: "Text", exact: true }).click();
      await inner.locator(".field-name-text [contenteditable=true]:visible").fill("First slide");
      await inner.locator("button.form-manager-done:visible").last().click();
    } else if (name === "Quiz") {
      await inner
        .getByLabel("Question type", { exact: true })
        .selectOption({ label: "True/False Question" });
      await inner.locator("[contenteditable=true]:visible").first().fill("The slide comes first.");
    } else {
      const exit = inner
        .getByText(/^exit$/i)
        .filter({ visible: true })
        .last();
      if (await exit.isVisible()) await exit.click();
      await inner.getByText("Add interactions", { exact: true }).first().click();
      const interaction = inner.getByRole("link", { name: "True/False Question", exact: true });
      await interaction.waitFor();
      if (await exit.isVisible()) await exit.click();
      await interaction.click();
      await inner.getByLabel("Pause video", { exact: true }).check();
      await inner
        .locator(".field-name-question [contenteditable=true]:visible")
        .fill("The quiz follows the slides.");
      await inner.locator("button.form-manager-done:visible").last().click();
    }
    await write(teacher, "/save", () => button(host(teacher), "Save lesson").click());
    await write(teacher, "/submit", () => button(host(teacher), "Submit for review").click());
  }

  const owner = await actor("owner");
  for (const name of ["Slides", "Quiz", "Interactive video"]) {
    stage = "owner review of " + name;
    await owner.goto(studio(course, lessons[name]));
    const panel = owner
      .locator(".figmaStudioLive > section.osPanel")
      .filter({ has: owner.getByTitle("Review " + name, { exact: true }) });
    await write(owner, "/review", () => button(panel, "Approve reviewed lesson").click());
  }
  stage = "owner publication";
  await write(owner, "/workspace", () => button(owner, "Publish course").click());

  stage = "Stripe payment";
  const learner = await actor("learner");
  await learner.goto(origin + "/academy/courses/" + created.channel.slug);
  const age = learner.getByRole("button", { name: /^I am 18 or older/ });
  if (await age.isVisible()) await age.click();
  await learner.getByRole("link", { name: "Buy course", exact: true }).click();
  const checkout = await write(learner, "/payment", () =>
    button(learner, "Continue to payment").click(),
  );
  assert.ok(
    checkout.publishableKey.startsWith("pk_test_") && checkout.sessionId.startsWith("cs_test_"),
  );
  const card = learner.frameLocator('iframe[title="Secure payment input frame"]');
  await card.locator('input[autocomplete="cc-number"]').fill("4242424242424242");
  await card.locator('input[autocomplete="cc-exp"]').fill("1235");
  await card.locator('input[autocomplete="cc-csc"]').fill("123");
  const zip = card.locator('input[autocomplete="postal-code"]');
  if (await zip.isVisible()) await zip.fill("10001");
  await button(learner, "Pay $2.50").click();
  const start = learner.getByRole("link", { name: "Start course" });
  const deadline = Date.now() + 90_000;
  while (!(await start.isVisible()) && Date.now() < deadline) {
    await delay(1000);
    const check = button(learner, "Check payment");
    if ((await check.isVisible()) && (await check.isEnabled())) await check.click();
  }
  await start.click();
  const enrol = database
    .prepare(
      "SELECT id FROM enrolments WHERE course_id=? AND stripe_session_id=? AND source='stripe'",
    )
    .get(course, checkout.sessionId);
  assert.ok(enrol);

  for (const [name, id] of Object.entries(lessons)) {
    stage = "complete " + name;
    await learner.goto(origin + "/academy/learn/" + course + "?lesson=" + id);
    if (name === "Intro") {
      await write(learner, "/progress", () => button(learner, "Mark complete").click());
    } else {
      const native = player(learner);
      if (name === "Quiz") {
        await native.getByRole("radio", { name: /True$/ }).click();
        await native.getByRole("button", { name: /^Check the answers/ }).click();
      }
      if (name === "Interactive video") {
        await native.getByRole("button", { name: /^Play/i }).first().click();
        await native.locator(".h5p-interaction-button:visible").first().click();
        await native.getByRole("radio", { name: /True$/ }).click();
        await native.getByRole("button", { name: /^Check/i }).click();
        await native.getByRole("button", { name: /Continue/i }).click();
      }
      const finish =
        name === "Slides"
          ? button(learner, "Complete lesson")
          : native.getByRole("button", { name: name === "Quiz" ? /Finish/i : /Submit Answers/i });
      const grade = await write(learner, "/results", () => finish.click());
      const attempt = database
        .prepare(
          "SELECT a.score FROM quiz_attempts a JOIN quizzes q ON q.id=a.quiz_id WHERE a.enrolment_id=? AND q.lesson_id=?",
        )
        .get(enrol.id, id);
      assert.equal(attempt?.score, 100);
      assert.equal(grade.score, attempt.score);
    }
  }
  stage = "certificate";
  const cert = database.prepare("SELECT id FROM certificates WHERE enrolment_id=?").get(enrol.id);
  assert.ok(cert);
  await learner.getByRole("link", { name: "Your certificate" }).click();
  await learner.waitForURL(origin + "/academy/certificates/" + cert.id);
  await learner.getByRole("heading", { name: title }).waitFor();
  const download = await learner
    .getByRole("link", { name: "Download certificate" })
    .getAttribute("href");
  const pdf = await learner.request.get(origin + download);
  assert.equal(pdf.status(), 200);
  assert.equal((await pdf.body()).subarray(0, 5).toString(), "%PDF-");
  console.log("Academy paid course walk passed");
} catch (error) {
  // Playwright call logs can contain checkout URLs or personal details.
  console.error("Academy paid course walk failed at " + stage + " (" + error.name + ")");
  process.exitCode = 1;
} finally {
  database?.close();
  try {
    await browser?.close();
  } finally {
    await fixture.close();
  }
}
