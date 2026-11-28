import assert from "node:assert/strict";
import test from "node:test";
import {
  ContentPermission,
  TemporaryFilePermission,
  GeneralPermission,
  UserDataPermission,
} from "@lumieducation/h5p-server/build/src/types.js";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";
const { h5pAuthoringPermissions } = await loadD1Module("lib/server/academy-h5p-permissions.ts", {
  ContentPermission,
  TemporaryFilePermission,
});
const scope = {
  organizationId: "org_tngo",
  courseId: "course",
  lessonId: "lesson",
  revisionId: "draft_revision",
  userId: "instructor",
};
const user = { id: "instructor", name: "", email: "", type: "local" };

test("H5P authoring permissions bind every content action to the authorized author and lesson", async () => {
  const permissions = h5pAuthoringPermissions(scope);
  for (const permission of [
    ContentPermission.Create,
    ContentPermission.Edit,
    ContentPermission.View,
    ContentPermission.List,
    ContentPermission.Delete,
  ]) {
    assert.equal(await permissions.checkForContent(user, permission, "lesson"), true);
    assert.equal(await permissions.checkForContent(user, permission, "other-lesson"), false);
    assert.equal(
      await permissions.checkForContent({ ...user, id: "other" }, permission, "lesson"),
      false,
    );
  }
  assert.equal(await permissions.checkForContent(user, ContentPermission.Create, undefined), true);
  assert.equal(await permissions.checkForContent(user, ContentPermission.Edit, undefined), false);
  for (const permission of [ContentPermission.Download, ContentPermission.Embed])
    assert.equal(await permissions.checkForContent(user, permission, "lesson"), false);
});

test("H5P cannot install executable libraries or write TNGO learner results through authoring permissions", async () => {
  const permissions = h5pAuthoringPermissions(scope);
  for (const permission of Object.values(GeneralPermission).filter((v) => typeof v === "number"))
    assert.equal(await permissions.checkForGeneralAction(user, permission), false);
  for (const permission of Object.values(UserDataPermission).filter((v) => typeof v === "number"))
    assert.equal(await permissions.checkForUserData(user, permission, "lesson", user.id), false);
  for (const permission of Object.values(TemporaryFilePermission).filter(
    (v) => typeof v === "number",
  )) {
    assert.equal(await permissions.checkForTemporaryFile(user, permission, "file"), true);
    assert.equal(
      await permissions.checkForTemporaryFile({ ...user, id: "other" }, permission, "file"),
      false,
    );
  }
  assert.equal(await permissions.checkForContent(user, 999, "lesson"), false);
  assert.equal(await permissions.checkForTemporaryFile(user, 999, "file"), false);
});
