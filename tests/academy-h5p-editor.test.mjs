import assert from "node:assert/strict";
import test from "node:test";
import { fixture, principal, release } from "./support/academy-h5p-fixture.mjs";

test("native D1 authorizes an actual upstream editor with private R2 storage and an offline installed catalog", async (t) => {
  const f = await fixture(t);
  const { editor, user, lessonId, mainLibrary } = await f.createAcademyH5pEditor(
    f.bucket,
    principal,
    f.draft.id,
    release,
  );
  assert.equal(user.email, "");
  assert.equal(lessonId, "lesson");
  assert.equal(mainLibrary.machineName, "H5P.QuestionSet");
  assert.equal(editor.config.fetchingDisabled, 1);
  assert.equal(editor.config.contentHubEnabled, false);
  assert.equal(editor.config.sendUsageStatistics, false);
  assert.equal(editor.config.setFinishedEnabled, false);
  assert.equal(editor.config.contentUserStateSaveInterval, false);
  const catalog = await editor.getContentTypeCache(user, "en");
  assert.deepEqual(
    catalog.libraries.map((x) => [x.machineName, x.installed, x.canInstall]),
    [["H5P.QuestionSet", true, false]],
  );
  assert.deepEqual(await editor.contentHub.getMetadata("en"), {
    disciplines: [],
    languages: [],
    levels: [],
    licenses: [],
  });
  const data = await editor.getLibraryData("H5P.QuestionSet", "1", "20");
  assert.equal(data.semantics[0].name, "text");
  assert.ok(data.javascript[0].includes(`${f.draft.id}/libraries/H5P.QuestionSet-1.20/script.js`));
  const model = await editor.render("lesson", "en", user);
  assert.equal(model.integration.user, undefined);
  assert.equal(model.integration.hubIsEnabled, false);
  assert.ok(model.scripts.every((url) => url.startsWith(`/api/academy-studio/h5p/${f.draft.id}/`)));
  await editor.saveOrUpdateContent(
    undefined,
    { text: "Private draft" },
    { title: "Draft quiz" },
    "H5P.QuestionSet 1.20",
    user,
  );
  assert.equal((await editor.getContent("lesson", user)).params.params.text, "Private draft");
  assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM lesson_progress").get().n, 0);
  assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM enrolments").get().n, 0);
  assert.equal(
    f.raw.prepare("SELECT status FROM courses WHERE id='course'").get().status,
    "published",
  );
});

test("editor construction rechecks membership and rejects absent, ambiguous or newer-core releases", async (t) => {
  const f = await fixture(t);
  await assert.rejects(
    f.createAcademyH5pEditor(
      f.bucket,
      { ...principal, accountUserId: "other" },
      f.draft.id,
      release,
    ),
  );
  await assert.rejects(
    f.createAcademyH5pEditor(f.bucket, principal, f.draft.id, { id: release.id, libraries: {} }),
    /single pinned/,
  );
  const newer = structuredClone(release);
  newer.libraries["H5P.QuestionSet-1.20"].metadata.coreApi.minorVersion = 28;
  await assert.rejects(
    f.createAcademyH5pEditor(f.bucket, principal, f.draft.id, newer),
    /unsupported core/,
  );
  const ambiguous = structuredClone(release);
  ambiguous.libraries["H5P.QuestionSet-1.21"] = structuredClone(
    ambiguous.libraries["H5P.QuestionSet-1.20"],
  );
  ambiguous.libraries["H5P.QuestionSet-1.21"].metadata.minorVersion = 21;
  await assert.rejects(
    f.createAcademyH5pEditor(f.bucket, principal, f.draft.id, ambiguous),
    /single pinned/,
  );
  f.raw.exec("UPDATE courses SET instructor_user_id='replacement' WHERE id='course'");
  await assert.rejects(f.createAcademyH5pEditor(f.bucket, principal, f.draft.id, release));
});

test("a draft cannot reopen against a different release or an unbound legacy session", async (t) => {
  const f = await fixture(t);
  const different = structuredClone(release);
  different.id = "b".repeat(64);
  const noReadBucket = {
    get() {
      throw new Error("Release mismatch must precede asset reads");
    },
  };
  await assert.rejects(
    f.createAcademyH5pEditor(noReadBucket, principal, f.draft.id, different),
    (error) => error.status === 409 && error.code === "ACADEMY_H5P_RELEASE_CHANGED",
  );
  f.raw.prepare("UPDATE academy_h5p_drafts SET release_id=NULL WHERE id=?").run(f.draft.id);
  await assert.rejects(
    f.createAcademyH5pEditor(noReadBucket, principal, f.draft.id, release),
    (error) => error.status === 409,
  );
  assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM lesson_progress").get().n, 0);
});

test("offline catalog values cannot be mutated or saved into runtime settings", async (t) => {
  const { h5pOfflineCatalog } = await fixture(t);
  const cache = h5pOfflineCatalog();
  (await cache.load("contentTypeCache")).push({ machineName: "untrusted" });
  assert.deepEqual(await cache.load("contentTypeCache"), []);
  assert.equal(await cache.load("uuid"), undefined);
  await assert.rejects(cache.save("uuid", "registration"), /disabled/);
});


