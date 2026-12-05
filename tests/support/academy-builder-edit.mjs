import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";

/** Previous autosaves may still be in flight. Follow the edited value through to review. */
export async function saveBuilderField(page, label, value, status = 200) {
  const posted = (response, suffix) =>
    new URL(response.url()).pathname.endsWith("/" + suffix) &&
    response.request().method() === "POST";
  const saved = page.waitForResponse(
    (r) => posted(r, "save") && r.request().postData()?.includes(value),
  );
  const submitted =
    status === 200
      ? page.waitForResponse(async (r) => {
          if (!posted(r, "submit")) return false;
          const save = await saved;
          return (
            r.url() === save.url().replace(/\/save$/, "/submit") &&
            r.request().headers()["if-match"] === save.headers().etag
          );
        })
      : null;
  const [save, submission] = await Promise.all([
    saved,
    submitted,
    page.getByLabel(label, { exact: true }).fill(value),
  ]);
  assert.equal(save.status(), status, await save.text());
  if (submission) {
    assert.equal(submission.status(), 200, await submission.text());
    const lesson = (await save.json()).id;
    const paramsUrl = save.url().replace(/\/save$/, "/params/" + encodeURIComponent(lesson));
    const current = await page.request.get(paramsUrl);
    assert.equal(current.status(), 200);
    assert.equal(current.headers().etag, save.headers().etag);
    assert.ok(JSON.stringify((await current.json()).params).includes(value));
  }
  return save;
}

/** Follow the author's saved version through the owner preview and persisted content check. */
export async function clearContentCheck(page, title, saved, databasePath) {
  const etag = saved.headers().etag;
  assert.match(etag, /^"[^"]+"$/);
  const reviewUrl = saved.url().replace(/\/save$/, "/review");
  const panel = page.getByRole("region", {
    name: "Illegal-content check for " + title,
    exact: true,
  });
  const preview = panel.frameLocator("iframe").locator("#lesson[data-version]");
  assert.equal(await preview.getAttribute("data-version"), JSON.parse(etag));
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url() === reviewUrl && r.request().method() === "POST"),
    panel.getByRole("button", { name: "Clear content check", exact: true }).click(),
  ]);
  assert.equal(response.status(), 200);
  assert.equal(response.request().headers()["if-match"], etag);
  const decision = await response.json();
  assert.equal(decision.outcome, "cleared");
  assert.ok(decision.publicationId);
  const database = new DatabaseSync(databasePath, { readOnly: true });
  try {
    const draftId = new URL(reviewUrl).pathname.split("/").at(-2);
    const check = database
      .prepare(
        `SELECT ck.submitted_etag, ck.publication_id, l.h5p_publication_id, c.status
         FROM course_lesson_content_checks ck JOIN academy_h5p_drafts d ON d.id=ck.draft_id
         JOIN lessons l ON l.id=d.lesson_id JOIN courses c ON c.id=l.course_id
         WHERE ck.draft_id=? AND ck.submitted_etag=? AND ck.submitted_etag=d.submitted_etag AND ck.outcome='cleared'`,
      )
      .get(draftId, JSON.parse(etag));
    assert.equal(check?.publication_id, decision.publicationId);
    assert.equal(check.h5p_publication_id, decision.publicationId);
    assert.equal(check.status, "draft");
    return { status: response.status(), clearedVersion: check.submitted_etag };
  } finally {
    database.close();
  }
}

export async function publishClearedCourse(teacher, origin, course, databasePath) {
  await teacher.goto(origin + "/course-studio?course=" + encodeURIComponent(course));
  await teacher.getByRole("button", { name: "Outline", exact: true }).click();
  const [published] = await Promise.all([
    teacher.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/academy-studio/workspace" &&
        r.request().method() === "POST" &&
        r.request().postDataJSON()?.action === "publish",
    ),
    teacher.getByRole("button", { name: "Publish course", exact: true }).click(),
  ]);
  assert.equal(published.status(), 200);
  assert.equal((await published.json()).isOwner, false);
  await teacher.getByRole("button", { name: "Unpublish course", exact: true }).waitFor();
  const database = new DatabaseSync(databasePath, { readOnly: true });
  try {
    assert.equal(
      database.prepare("SELECT status FROM courses WHERE id=?").get(course).status,
      "published",
    );
  } finally {
    database.close();
  }
}
