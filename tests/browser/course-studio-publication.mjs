// Run after a production build. Chromium uses the disposable Academy Worker and local media fixture.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright";
import { startAcademyWorker } from "./academy-local-worker.mjs";
import { launchBrowser } from "../support/browser.mjs";

const fixture = await startAcademyWorker();
const database = new DatabaseSync(fixture.databasePath);
let browser;
try {
  browser = await launchBrowser(chromium);
  async function actor(role) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await fixture.configureContext(context, role);
    await context.addInitScript(() => sessionStorage.setItem("tngo-age-confirmed", "yes"));
    return context.newPage();
  }
  const teacher = await actor("instructor");
  const owner = await actor("owner");
  const other = await actor("learner");
  const button = (page, name) => page.getByRole("button", { name, exact: true }).first();
  function response(page, path) {
    return page.waitForResponse(
      (r) => r.request().method() === "POST" && new URL(r.url()).pathname.endsWith(path),
    );
  }
  async function write(page, path, change) {
    const [result] = await Promise.all([response(page, path), change()]);
    assert.equal(result.status(), 200, await result.text());
    return result.json();
  }

  // Give the independent fixture identity its own verified instructor channel.
  database.exec(`PRAGMA foreign_keys=ON;
    INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status)
      VALUES('other','org_tngo','other','Other','instructor','verified','active');
    INSERT INTO channel_studio_workspaces(channel_id,organization_id,status,terms_version,created_by,updated_by)
      VALUES('other','org_tngo','active','channel_media_terms_v1','owner@tngo.test','owner@tngo.test');
    INSERT INTO channel_invitations(id,organization_id,channel_id,invited_email,role,token_sha256,status,expires_at,invited_by,accepted_by,accepted_at)
      VALUES('invite2','org_tngo','other','learner@tngo.test','brand_editor',lower(hex(randomblob(32))),'accepted','2099-01-01','owner@tngo.test','learner@tngo.test',CURRENT_TIMESTAMP);
    INSERT INTO channel_memberships(id,organization_id,channel_id,user_email,account_user_id,role,status,invitation_id,invited_by,invited_at,activated_by,activated_at)
      VALUES('member2','org_tngo','other','learner@tngo.test','clerk:user_learner','brand_editor','active','invite2','owner@tngo.test',CURRENT_TIMESTAMP,'owner@tngo.test',CURRENT_TIMESTAMP);`);
  async function create(page, title) {
    await page.goto(fixture.origin + "/course-studio");
    await button(page, "Create course").click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Course title").fill(title);
    return (await write(page, "/workspace", () => button(dialog, "Create course").click())).channel
      .id;
  }
  const course = await create(teacher, "Teacher publication");
  const independent = await other.request.post(fixture.origin + "/api/academy-studio/workspace", {
    headers: { origin: fixture.origin },
    data: { action: "create", name: "Independent course", channel: "gunsmith" },
  });
  assert.equal(independent.status(), 200, await independent.text());
  assert.notEqual((await independent.json()).channel.id, course);
  await button(teacher, "Outline").click();
  const upload = teacher
    .getByLabel("Upload intro video, 16:9, two minutes or less", { exact: true })
    .first();
  await upload.waitFor({ state: "attached" });
  const ready = teacher.waitForResponse(
    async (r) =>
      r.request().method() === "POST" &&
      new URL(r.url()).pathname.endsWith("/workspace/upload") &&
      (!r.ok() || (await r.json()).ready === true),
    { timeout: 200000 },
  );
  const [uploaded] = await Promise.all([ready, upload.setInputFiles(fixture.video)]);
  assert.equal(uploaded.status(), 200, await uploaded.text());
  await button(teacher, "Add Slides").click();
  const dialog = teacher.getByRole("dialog");
  await dialog.getByLabel("Lesson title").fill("Versioned lesson");
  const added = await write(teacher, "/workspace", () => button(dialog, "Add").click());
  const lesson = added.lessons.at(-1).id;
  const route = fixture.origin + "/course-studio?" + new URLSearchParams({ course, lesson });
  await button(teacher, "Lesson editor").click();
  await button(teacher, "Add slide").click();
  const title = teacher.getByLabel("Slide title", { exact: true }).first();
  await write(teacher, "/submit", () => title.fill("First saved title"));
  await teacher.goto(route);
  await title.waitFor();
  assert.equal(await title.inputValue(), "First saved title");
  const readDraft = () =>
    database
      .prepare(
        "SELECT id,submitted_etag FROM academy_h5p_drafts WHERE lesson_id=? AND submitted_etag IS NOT NULL",
      )
      .get(lesson);
  const first = readDraft();
  const save = response(teacher, "/save");
  const submitted = response(teacher, "/submit");
  await title.fill("Final edit before submission");
  assert.equal(
    await teacher.evaluate(
      () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    ),
    true,
  );
  await button(teacher, "Pricing").click();
  const saveResponse = await save;
  const submitResponse = await submitted;
  assert.equal(saveResponse.status(), 200);
  assert.equal(submitResponse.status(), 200);
  const second = readDraft();
  assert.notEqual(first.submitted_etag, second.submitted_etag);
  const etag = JSON.stringify(second.submitted_etag);
  assert.equal(saveResponse.headers().etag, etag);
  assert.equal(submitResponse.request().headers()["if-match"], etag);
  const saved = await teacher.request.get(
    fixture.origin + "/api/academy-studio/h5p/" + second.id + "/params/" + lesson,
  );
  assert.equal(saved.headers().etag, JSON.stringify(second.submitted_etag));
  assert.match(JSON.stringify(await saved.json()), /Final edit before submission/);
  const unchecked = await teacher.request.get(
    fixture.origin + "/api/academy-studio/workspace?course=" + course,
  );
  const premature = await teacher.request.post(
    fixture.origin + "/api/academy-studio/workspace?course=" + course,
    {
      headers: { origin: fixture.origin },
      data: { action: "publish", version: (await unchecked.json()).version },
    },
  );
  assert.equal(premature.status(), 400);
  assert.match(await premature.text(), /illegal-content check/);
  const ownerState = await owner.request.get(
    fixture.origin + "/api/academy-studio/workspace?course=" + course,
  );
  assert.equal(ownerState.status(), 200, await ownerState.text());
  assert.equal((await ownerState.json()).isOwner, true);
  await owner.goto(route);
  await button(owner, "Clear content check").waitFor();
  await owner.waitForFunction(
    () =>
      !!document
        .querySelector('iframe[title^="Review "]')
        ?.contentDocument?.getElementById("lesson")?.dataset.version,
  );
  const previewVersion = await owner
    .frameLocator('iframe[title^="Review "]')
    .locator("#lesson")
    .getAttribute("data-version");
  assert.equal(previewVersion, second.submitted_etag);
  const decision = await write(owner, "/review", () =>
    button(owner, "Clear content check").click(),
  );
  assert.equal(decision.outcome, "cleared");
  const check = database
    .prepare(
      "SELECT submitted_etag,publication_id FROM course_lesson_content_checks WHERE draft_id=? AND outcome='cleared'",
    )
    .get(second.id);
  assert.equal(check.submitted_etag, second.submitted_etag);
  assert.equal(check.publication_id, decision.publicationId);
  assert.equal(
    database.prepare("SELECT h5p_publication_id FROM lessons WHERE id=?").get(lesson)
      .h5p_publication_id,
    check.publication_id,
  );
  const courseState = () =>
    database.prepare("SELECT status,version FROM courses WHERE id=?").get(course);
  const requestAction = (page, action, version) =>
    page.request.post(fixture.origin + "/api/academy-studio/workspace?course=" + course, {
      headers: { origin: fixture.origin },
      data: { action, version },
    });
  const eligible = courseState();
  assert.equal(eligible.status, "draft");
  assert.equal((await requestAction(other, "publish", eligible.version)).status(), 403);
  assert.deepEqual(courseState(), eligible);
  await teacher.goto(route);
  await button(teacher, "Outline").click();
  const published = await write(teacher, "/workspace", () =>
    button(teacher, "Publish course").click(),
  );
  assert.equal(courseState().status, "published");
  await button(teacher, "Unpublish course").waitFor();
  if (process.env.TNGO_STUDIO_EVIDENCE_DIR) {
    for (const width of [390, 1440, 1920]) {
      await teacher.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      await teacher.evaluate(() => document.fonts.ready);
      await button(teacher, "Unpublish course").waitFor();
      await teacher.screenshot({
        path: process.env.TNGO_STUDIO_EVIDENCE_DIR + "/outline-" + width + ".png",
        fullPage: true,
        animations: "disabled",
      });
    }
  }
  assert.equal((await requestAction(other, "unpublish", published.version)).status(), 403);
  const unpublish = await requestAction(teacher, "unpublish", published.version);
  assert.equal(unpublish.status(), 200, await unpublish.text());
  const beforeRevocation = courseState();
  assert.equal(beforeRevocation.status, "draft");
  database
    .prepare(
      "UPDATE channel_memberships SET status='revoked',revoked_by='owner@tngo.test',revoked_at=CURRENT_TIMESTAMP,revocation_reason='local verification' WHERE id='member'",
    )
    .run();
  assert.equal((await requestAction(teacher, "publish", beforeRevocation.version)).status(), 403);
  assert.deepEqual(courseState(), beforeRevocation);
  console.log(
    JSON.stringify({
      savedETag: saveResponse.headers().etag,
      submittedETag: second.submitted_etag,
      previewVersion,
      checkedETag: check.submitted_etag,
      publicationId: decision.publicationId,
      teacherPublish: 200,
      foreignPublish: 403,
      revokedPublish: 403,
    }),
  );
  console.log(
    "Passed teacher creation, save, reload, immediate edit, tab change, exact-version submission, owner clearance, intro upload, teacher publication, second teacher isolation and revoked access.",
  );
} finally {
  database.close();
  await browser?.close();
  await fixture.close();
}
