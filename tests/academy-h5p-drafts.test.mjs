import assert from "node:assert/strict";
import test from "node:test";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";
import { Readable } from "node:stream";

const content = await loadD1Module("lib/server/academy-h5p-content-storage.ts", { Readable });
const temporary = await loadD1Module("lib/server/academy-h5p-temporary-storage.ts", {
  Readable,
  Buffer,
  ...content,
});

const releaseId = "a".repeat(64);
const principal = {
  organizationId: "org_tngo",
  accountUserId: "instructor",
  isOwner: false,
  channels: [{ channelType: "instructor", role: "brand_editor" }],
};
class AcademyStudioInputError extends Error {
  constructor(code, message, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}
async function fixture(t) {
  const f = await d1Fixture(t);
  const studio = await loadD1Module("lib/server/academy-d1-studio.ts", {
    ...f.deps,
    AcademyStudioInputError,
  });
  const drafts = await loadD1Module("lib/server/academy-h5p-drafts.ts", {
    ...f.deps,
    ...content,
    ...temporary,
    studioScope: studio.studioScope,
    AcademyStudioInputError,
  });
  f.raw.exec("UPDATE lessons SET kind='slides' WHERE id='lesson'");
  return { ...f, drafts };
}

test("native D1 allocates isolated private H5P edit sessions without publishing or granting access", async (t) => {
  const { raw, drafts } = await fixture(t);
  const first = await drafts.createH5pDraft(principal, "course", "lesson", releaseId);
  const second = await drafts.createH5pDraft(principal, "course", "lesson", releaseId);
  assert.notEqual(first.id, second.id);
  assert.equal(first.mainLibrary, "H5P.CoursePresentation");
  assert.equal(first.releaseId, releaseId);
  assert.equal((await drafts.authorizeH5pDraft(principal, first.id)).release_id, releaseId);
  assert.equal((await drafts.authorizeH5pDraft(principal, first.id)).lesson_id, "lesson");
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM academy_h5p_drafts").get().n, 2);
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM enrolments").get().n, 0);
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM lesson_progress").get().n, 0);
  assert.deepEqual(raw.prepare("PRAGMA foreign_key_check").all(), []);
});

test("draft creation rejects invalid release identities without allocating sessions", async (t) => {
  const { raw, drafts } = await fixture(t);
  for (const id of ["", "../release", "A".repeat(64), "g".repeat(64), "a".repeat(63)]) {
    await assert.rejects(
      drafts.createH5pDraft(principal, "course", "lesson", id),
      (error) => error.status === 503,
    );
  }
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM academy_h5p_drafts").get().n, 0);
});

test("H5P drafts reject other instructors, organizations, learners, mismatched lessons and archived content", async (t) => {
  const { raw, drafts } = await fixture(t);
  const draft = await drafts.createH5pDraft(principal, "course", "lesson", releaseId);
  for (const actor of [
    { ...principal, accountUserId: "other" },
    { ...principal, organizationId: "other_org" },
    { ...principal, channels: [] },
  ]) {
    await assert.rejects(() => drafts.createH5pDraft(actor, "course", "lesson", releaseId));
    await assert.rejects(() => drafts.authorizeH5pDraft(actor, draft.id));
  }
  await assert.rejects(() => drafts.createH5pDraft(principal, "course", "other_lesson", releaseId));
  raw.exec("UPDATE lessons SET kind='document' WHERE id='lesson'");
  await assert.rejects(() => drafts.authorizeH5pDraft(principal, draft.id));
  await assert.rejects(() => drafts.createH5pDraft(principal, "course", "lesson", releaseId));
  raw.exec("UPDATE lessons SET kind='slides',status='archived' WHERE id='lesson'");
  await assert.rejects(() => drafts.authorizeH5pDraft(principal, draft.id));
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM academy_h5p_drafts").get().n, 1);
});

test("H5P draft storage is reauthorized after course ownership changes and D1 rejects cross-course records", async (t) => {
  const { raw, drafts } = await fixture(t);
  const draft = await drafts.createH5pDraft(principal, "course", "lesson", releaseId);
  const temporaryStorage = await drafts.h5pDraftTemporaryStorage({}, principal, draft.id);
  assert.ok(temporaryStorage.prefix.endsWith(`/${draft.id}/temporary/instructor/`));
  raw.exec("UPDATE courses SET instructor_user_id='replacement' WHERE id='course'");
  await assert.rejects(() => drafts.authorizeH5pDraft(principal, draft.id));
  await assert.rejects(() => drafts.h5pDraftTemporaryStorage({}, principal, draft.id));
  assert.throws(
    () =>
      raw.exec(
        "INSERT INTO academy_h5p_drafts(id,organization_id,course_id,lesson_id,created_by,main_library) VALUES('draft_bad','other_org','course','lesson','instructor','H5P.QuestionSet')",
      ),
    /FOREIGN KEY/,
  );
  assert.throws(
    () =>
      raw.exec(
        "INSERT INTO academy_h5p_drafts(id,organization_id,course_id,lesson_id,created_by,main_library) VALUES('draft_bad','org_tngo','course','other_lesson','instructor','H5P.QuestionSet')",
      ),
    /FOREIGN KEY/,
  );
});
