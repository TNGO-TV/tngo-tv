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
  if (submission) assert.equal(submission.status(), 200, await submission.text());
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
        "SELECT submitted_etag,publication_id FROM course_lesson_content_checks WHERE draft_id=? AND submitted_etag=? AND outcome='cleared'",
      )
      .get(draftId, JSON.parse(etag));
    assert.equal(check?.publication_id, decision.publicationId);
    return { status: response.status(), clearedVersion: check.submitted_etag };
  } finally {
    database.close();
  }
}
