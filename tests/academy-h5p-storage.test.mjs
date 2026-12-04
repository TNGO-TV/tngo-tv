import assert from "node:assert/strict";
import test from "node:test";
import { Readable } from "node:stream";
import { createWorker, scriptManifest } from "./support/miniflare.mjs";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";

const { H5pR2ContentStorage, h5pFilePath } = await loadD1Module(
  "lib/server/academy-h5p-content-storage.ts",
  { Readable },
);
const user = { id: "instructor", name: "", email: "", type: "local" };
const scope = {
  organizationId: "org_tngo",
  courseId: "course",
  lessonId: "lesson",
  revisionId: "draft_revision",
  userId: user.id,
};
async function fixture(t) {
  const runtime = createWorker({
    manifest: scriptManifest(
      'export default { fetch() { return new Response("local storage fixture"); } };',
    ),
    env: { BUCKET: { type: "r2", name: "BUCKET" } },
  });
  t.after(() => runtime.dispose());
  const bucket = await runtime.getR2Bucket("BUCKET");
  return { bucket, storage: new H5pR2ContentStorage(bucket, scope) };
}

test("H5P draft manifests and streamed files round-trip through actual local R2 with ranges", async (t) => {
  const { storage } = await fixture(t);
  const metadata = {
    mainLibrary: "H5P.CoursePresentation",
    preloadedDependencies: [],
    title: "Title",
  };
  assert.equal(await storage.addContent(metadata, { slides: [] }, user), "lesson");
  assert.deepEqual(await storage.getMetadata("lesson", user), metadata);
  assert.deepEqual(await storage.getParameters("lesson", user), { slides: [] });
  await storage.addFile("lesson", "images/cover.png", Readable.from([Buffer.from("abcdef")]), user);
  const stream = await storage.getFileStream("lesson", "images/cover.png", user, 1, 3);
  let text = "";
  for await (const chunk of stream) text += chunk.toString();
  assert.equal(text, "bcd");
  assert.equal((await storage.getFileStats("lesson", "images/cover.png", user)).size, 6);
  assert.deepEqual(await storage.listFiles("lesson", user), ["images/cover.png"]);
  assert.deepEqual(await storage.listContent(user), ["lesson"]);
});

test("H5P scope, user, path and revision checks prevent reads or writes outside the draft", async (t) => {
  const { bucket, storage } = await fixture(t);
  for (const path of [
    "../secret",
    "/absolute",
    "x/../secret",
    "x\\secret",
    "%2e%2e/secret",
    "x//secret",
    "x/./secret",
    "x\0secret",
  ])
    assert.throws(() => h5pFilePath(path));
  assert.throws(
    () => new H5pR2ContentStorage(bucket, { ...scope, revisionId: "published_revision" }),
  );
  assert.throws(() => new H5pR2ContentStorage(bucket, { ...scope, userId: undefined }));
  await assert.rejects(() => storage.getMetadata("lesson", { ...user, id: "other" }), /access/);
  await assert.rejects(() => storage.getMetadata("other-lesson", user), /access/);
  await assert.rejects(() => storage.getMetadata("lesson"), /access/);
  await assert.rejects(
    () =>
      storage.addFile("lesson", "file.txt", Readable.from(["private"]), { ...user, id: "other" }),
    /access/,
  );
  await assert.rejects(() => storage.getFileStream("lesson", "file.txt", user, -1), /range/);
  await assert.rejects(
    () => storage.addContent({ mainLibrary: "Other.Code" }, {}, user),
    /Unsupported/,
  );
  assert.equal((await bucket.list()).objects.length, 0);
});

test("H5P conditional writes prevent replacement and draft deletion preserves published objects", async (t) => {
  const { bucket, storage } = await fixture(t);
  const write = (text) => storage.addFile("lesson", "file.txt", Readable.from([text]), user);
  await write("original");
  await write("original");
  await assert.rejects(() => write("replacement"), /already exists/);
  const published =
    storage.prefix.replace("/draft_revision/", "/published_revision/") + "files/file.txt";
  await bucket.put(published, "published");
  await storage.deleteContent("lesson", user);
  assert.deepEqual(await storage.listFiles("lesson", user), []);
  assert.equal(await (await bucket.get(published)).text(), "published");
});

test("H5P oversized inputs are rejected before any R2 object is committed", async (t) => {
  const { bucket, storage } = await fixture(t);
  await assert.rejects(
    () =>
      storage.addFile(
        "lesson",
        "oversized",
        Readable.from([Buffer.alloc(9 * 1024 * 1024), Buffer.alloc(8 * 1024 * 1024)]),
        user,
      ),
    /16 MiB/,
  );
  await assert.rejects(
    () =>
      storage.addContent(
        { mainLibrary: "H5P.QuestionSet" },
        { text: "x".repeat(2 * 1024 * 1024) },
        user,
      ),
    /too large/,
  );
  assert.equal((await bucket.list()).objects.length, 0);
});
