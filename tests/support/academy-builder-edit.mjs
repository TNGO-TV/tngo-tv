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
