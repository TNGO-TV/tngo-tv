// Run after npm run build. --live uses the two private Playwright storage-state
// paths TNGO_OWNER_STATE and TNGO_LEARNER_STATE, plus TNGO_TEST_EMAIL and a
// harmless, owned TNGO_TEST_CLIP (16:9). The default runs in disposable D1.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { launchBrowser } from "../support/browser.mjs";
import { startAcademyWorker } from "./academy-local-worker.mjs";

const live = process.argv.includes("--live");
const required = (name) => {
  if (!process.env[name]) throw new Error(name + " is required");
  return process.env[name];
};
const email = live ? required("TNGO_TEST_EMAIL") : "learner@tngo.test";
const ownerState = live && required("TNGO_OWNER_STATE");
const learnerState = live && required("TNGO_LEARNER_STATE");
const video = live && required("TNGO_TEST_CLIP");
const fixture = live ? null : await startAcademyWorker({ forwardStripe: false, paidLearner: true });
const origin = fixture?.origin ?? "https://tngo.tv";
const title = "Academy beta check " + randomUUID();
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const workspace = "/api/academy-studio/workspace";
let browser, owner, course;
let stage = "sign in";
async function actor(role, state) {
  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: 1440, height: 1000 },
    ...(state ? { storageState: state } : {}),
  });
  context.setDefaultTimeout(30000);
  if (fixture) await fixture.configureContext(context, role);
  return context.newPage();
}
async function write(page, path, action, predicate = () => true) {
  const [response] = await Promise.all([
    page.waitForResponse(
      async (r) =>
        new URL(r.url()).pathname.endsWith(path) &&
        r.request().method() === "POST" &&
        (!r.ok() || (await predicate(r))),
      { timeout: path === "/workspace/upload" ? 200_000 : 30_000 },
    ),
    action(),
  ]);
  if (!response.ok()) {
    const code = (await response.json().catch(() => ({}))).error;
    console.error("Academy write response status: " + response.status());
    if (typeof code === "string" && /^[A-Z_]{1,80}$/.test(code))
      console.error("Academy write response code: " + code);
  }
  assert.ok(response.ok(), stage + " HTTP " + response.status());
  if (fixture && path === "/api/academy/instructor-applications")
    assert.ok(fixture.challenge.verified > 0);
  return response;
}
async function visit(page, url) {
  const res = await page.goto(url);
  if (!res?.ok()) console.error("Academy page response status: " + (res?.status() ?? "none"));
  assert.ok(res?.ok(), stage + " page unavailable");
  await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
  const age = page.getByRole("button", { name: /^I am 18 or older/ });
  if (await age.isVisible()) await age.click();
}

try {
  // This dedicated process exercises real H.264 upload and playback.
  if (process.env.CHROME_BIN && !process.env.TNGO_CHROMIUM_PATH)
    process.env.TNGO_CHROMIUM_PATH = process.env.CHROME_BIN;
  browser = await launchBrowser(chromium, {
    ...fixture?.browserOptions,
    headless: !process.argv.includes("--headed"),
  });
  owner = await actor("owner", ownerState);
  const learner = await actor("learner", learnerState);
  stage = "instructor application";
  await visit(learner, "/academy/teach");
  const form = learner.getByRole("form", { name: "Instructor application" });
  await form.getByLabel("Name", { exact: true }).fill("Academy Instructor Candidate");
  await form.getByLabel("Email", { exact: true }).fill(email);
  await form.getByLabel("Phone", { exact: true }).fill("+12025550100");
  await form.getByLabel("Country / region").fill("United States");
  await form.locator('input[name="channels"]').first().check();
  await form.getByLabel("Experience").fill("Testing the invited Academy member journey.");
  await form.getByLabel("Video link").fill(origin + "/watch");
  await form.getByLabel("I agree to the instructor terms").check();
  const vaultConsent = form.getByRole("checkbox", {
    name: /I agree to the TNGO Terms of Use and consent/,
  });
  assert.equal(await vaultConsent.isChecked(), false);
  assert.equal(await button(form, "Apply").isDisabled(), true);
  let applicationPosts = 0;
  learner.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/academy/instructor-applications"
    )
      applicationPosts++;
  });
  await form.evaluate((element) =>
    element.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
  );
  await form.getByRole("alert").filter({ hasText: "Accept the contact-vault terms" }).waitFor();
  assert.equal(applicationPosts, 0);
  await vaultConsent.check();
  await form.getByLabel("Phone", { exact: true }).fill("202-555-0100");
  await button(form, "Apply").click();
  await form.getByRole("alert").filter({ hasText: "international phone number" }).waitFor();
  assert.equal(applicationPosts, 0);
  await form.getByLabel("Phone", { exact: true }).fill("+12025550100");
  const application = await (
    await write(learner, "/instructor-applications", () => button(form, "Apply").click())
  ).json();
  assert.ok(application.id);
  assert.equal(applicationPosts, 1);
  if (fixture) {
    assert.equal(fixture.vaultedContacts.length, 1);
    assert.equal(fixture.vaultedContacts[0].accountUserId, "trigger:user_learner");
    assert.equal(fixture.vaultedContacts[0].phoneNumber, "+12025550100");
  }
  await learner.getByRole("heading", { name: "Application sent" }).waitFor();
  await visit(owner, "/studio/leads");
  await owner
    .getByRole("row")
    .filter({ hasText: application.id })
    .getByText("instructor", { exact: true })
    .waitFor();
  stage = "course creation";
  await visit(owner, "/course-studio");
  await button(owner, "Create course").click();
  const dialog = owner.getByRole("dialog");
  await dialog.getByLabel("Course title").fill(title);
  const created = await (
    await write(owner, workspace, () => button(dialog, "Create course").click())
  ).json();
  assert.equal(created.channel.name, title);
  course = created.channel.id;
  await owner.getByRole("heading", { name: "Course outline" }).waitFor();
  await owner.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
  stage = "Mux lesson upload";
  assert.ok(
    await owner.evaluate(() =>
      document.createElement("video").canPlayType('video/mp4; codecs="avc1.42E01E"'),
    ),
    "The Academy journey requires an H.264-capable browser for lesson upload and playback.",
  );
  await write(
    owner,
    "/workspace/upload",
    () =>
      owner
        .getByLabel("Upload intro video, 16:9, two minutes or less")
        .setInputFiles(video || fixture.video),
    async (r) => (await r.json()).ready === true,
  );
  await owner.getByText("Replace intro video", { exact: false }).waitFor();
  stage = "quiz authoring and review";
  await button(owner, "Add Quiz").click();
  await dialog.getByLabel("Lesson title").fill("Beta quiz");
  const updated = await (await write(owner, workspace, () => button(dialog, "Add").click())).json();
  const quiz = updated.lessons.find((l) => l.name === "Beta quiz");
  const intro = updated.lessons.find((l) => l.tags.includes("intro"));
  assert.ok(quiz && intro);
  await button(owner, "Lesson editor").click();
  if (!(await owner.getByLabel("Question", { exact: true }).isVisible()))
    await button(owner, "Add question").click();
  await button(owner, "True / false").click();
  await write(owner, "/submit", () =>
    owner.getByLabel("Question", { exact: true }).fill("A triangle has three sides."),
  );
  const editor = "/course-studio?" + new URLSearchParams({ course, lesson: quiz.id });
  await visit(owner, editor);
  await write(owner, "/review", () => button(owner, "Clear content check").click());
  stage = "publication";
  await write(owner, workspace, () => button(owner, "Publish course").click());
  stage = "enrolment";
  await visit(learner, "/academy/courses/" + encodeURIComponent(created.channel.slug));
  await write(learner, "/enroll", () => button(learner, "Join free").first().click());
  stage = "lesson playback";
  const learn = "/academy/learn/" + encodeURIComponent(course);
  await visit(learner, learn + "?lesson=" + encodeURIComponent(intro.id));
  await button(learner.locator(".tngoPlayer"), "Play").click();
  await learner.waitForFunction(() =>
    Array.from(document.querySelectorAll(".tngoPlayer video")).some((v) => v.currentTime > 0),
  );
  await write(learner, "/progress", () => button(learner, "Mark complete").click());
  stage = "quiz and certificate";
  await visit(learner, learn + "?lesson=" + encodeURIComponent(quiz.id));
  const h5p = learner
    .frameLocator('iframe[title="TNGO interactive lesson"]')
    .frameLocator("iframe.h5p-iframe");
  stage = "select quiz answer";
  await h5p.getByRole("radio", { name: /True$/ }).click();
  await h5p.getByRole("button", { name: /Check the answers/i }).click();
  stage = "submit quiz";
  const grade = await (
    await write(learner, "/results", () =>
      h5p.getByRole("button", { name: /Finish/i }).press("Enter"),
    )
  ).json();
  assert.equal(grade.passed, true);
  stage = "certificate";
  await learner.getByRole("link", { name: "Your certificate" }).click();
  await learner.waitForURL(
    (url) => url.origin === origin && url.pathname.startsWith("/academy/certificates/"),
  );
  for (const width of [390, 1440]) {
    await learner.setViewportSize({ width, height: 900 });
    assert.ok((await learner.reload()).ok());
    await learner.getByRole("heading", { name: "Certificate", exact: true }).waitFor();
    await learner.getByRole("heading", { name: title, exact: true }).waitFor();
    assert.ok(await learner.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
} catch (error) {
  const line = error.stack?.match(/t6-academy-run\.mjs:(\d+)/)?.[1];
  console.error("Failure at script line " + (line ?? "unknown") + " (" + error.name + ")");
  // Browser errors can contain invitation URLs, session identifiers, or email.
  console.error("Academy walk failed at " + stage);
  process.exitCode = 1;
} finally {
  try {
    if (owner && course) {
      await visit(owner, "/course-studio?course=" + encodeURIComponent(course));
      await owner.getByRole("heading", { name: title, exact: true }).waitFor();
      if (await button(owner, "Unpublish course").isVisible())
        await write(owner, workspace, () => button(owner, "Unpublish course").click());
      await button(owner, "Publish course").waitFor();
    }
  } catch {
    console.error("Verify unpublished status of " + title + " in Course Studio");
    process.exitCode = 1;
  } finally {
    await browser?.close();
    await fixture?.close();
  }
}
if (!process.exitCode) console.log("T6 " + (live ? "tngo.tv" : "local") + " Academy walk passed");
