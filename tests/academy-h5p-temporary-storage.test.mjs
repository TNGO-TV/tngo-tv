import assert from "node:assert/strict";
import test from "node:test";
import { Readable } from "node:stream";
import { createWorker, scriptManifest } from "./support/miniflare.mjs";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";
import TemporaryModule from "@lumieducation/h5p-server/build/src/TemporaryFileManager.js";
import * as enums from "@lumieducation/h5p-server/build/src/types.js";

const TemporaryFileManager = TemporaryModule.default ?? TemporaryModule;
const content = await loadD1Module("lib/server/academy-h5p-content-storage.ts", { Readable });
const { H5pR2TemporaryStorage } = await loadD1Module(
  "lib/server/academy-h5p-temporary-storage.ts",
  { Readable, Buffer, ...content },
);
const { h5pAuthoringPermissions } = await loadD1Module("lib/server/academy-h5p-permissions.ts", {
  ContentPermission: enums.ContentPermission,
  TemporaryFilePermission: enums.TemporaryFilePermission,
});
const user = { id: "instructor", email: "", name: "", type: "local" };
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
      'export default { fetch() { return new Response("temporary storage fixture"); } };',
    ),
    env: { BUCKET: { type: "r2", name: "BUCKET" } },
  });
  t.after(() => runtime.dispose());
  const bucket = await runtime.getR2Bucket("BUCKET");
  let time = Date.now();
  const storage = new H5pR2TemporaryStorage(bucket, scope, () => time);
  return {
    bucket,
    storage,
    expiry: () => new Date(time + 60000),
    advance: (ms) => {
      time += ms;
    },
  };
}
async function text(stream) {
  let result = "";
  for await (const chunk of stream) {
    assert.ok(Buffer.isBuffer(chunk));
    result += chunk.toString();
  }
  return result;
}
test("temporary uploads round-trip and range-read in actual R2 without entering content file lists", async (t) => {
  const f = await fixture(t);
  const saved = await f.storage.saveFile(
    "images/cover.png",
    Readable.from(["abcdef"]),
    user,
    f.expiry(),
  );
  assert.equal(saved.ownedByUserId, user.id);
  assert.equal(await f.storage.fileExists(saved.filename, user), true);
  assert.equal((await f.storage.getFileStats(saved.filename, user)).size, 6);
  assert.equal(await text(await f.storage.getFileStream(saved.filename, user, 1, 3)), "bcd");
  assert.deepEqual(await f.storage.listFiles(user), [saved]);
  assert.deepEqual(
    await new content.H5pR2ContentStorage(f.bucket, scope).listFiles("lesson", user),
    [],
  );
  const other = new H5pR2TemporaryStorage(f.bucket, { ...scope, revisionId: "draft_other" });
  assert.equal(await other.fileExists(saved.filename, user), false);
  assert.deepEqual(await other.listFiles(), []);
  const otherTenant = new H5pR2TemporaryStorage(f.bucket, {
    ...scope,
    organizationId: "other_org",
  });
  assert.deepEqual(await otherTenant.listFiles(), []);
  assert.equal(await otherTenant.fileExists(saved.filename, user), false);
});
test("temporary files reject cross-user access, unsafe paths, invalid expiry and oversized uploads", async (t) => {
  const f = await fixture(t),
    other = { ...user, id: "other" };
  for (const operation of [
    () => f.storage.saveFile("file", Readable.from(["private"]), other, f.expiry()),
    () => f.storage.fileExists("file", other),
    () => f.storage.getFileStats("file", other),
    () => f.storage.getFileStream("file", other),
    () => f.storage.listFiles(other),
    () => f.storage.deleteFile("file", other.id),
  ])
    await assert.rejects(operation, /access/);
  for (const path of ["../secret", "/absolute", "x//y", "%2e%2e/x", "x\\y"])
    await assert.rejects(
      f.storage.saveFile(path, Readable.from(["private"]), user, f.expiry()),
      /path/,
    );
  for (const expiry of [new Date(0), new Date(NaN), new Date(Date.now() + 3 * 60 * 60 * 1000)])
    await assert.rejects(
      f.storage.saveFile("file", Readable.from(["private"]), user, expiry),
      /expiry/,
    );
  await assert.rejects(
    f.storage.saveFile(
      "large",
      Readable.from([Buffer.alloc(9 * 1024 * 1024), Buffer.alloc(8 * 1024 * 1024)]),
      user,
      f.expiry(),
    ),
    /16 MiB/,
  );
  await assert.rejects(f.storage.getFileStream("file", user, -1), /range/);
  const expiry = f.expiry();
  const slow = Readable.from(
    (async function* () {
      yield Buffer.from("first");
      f.advance(60001);
      yield Buffer.from("last");
    })(),
  );
  await assert.rejects(
    f.storage.saveFile("expired-upload", slow, user, expiry),
    /expired during upload/,
  );
  assert.equal((await f.bucket.list()).objects.length, 0);
});
test("conditional uploads cannot replace a racing file; expired reads fail and cleanup stays scoped", async (t) => {
  const f = await fixture(t);
  const results = await Promise.allSettled(
    ["first", "second"].map((value) =>
      f.storage.saveFile("file", Readable.from([value]), user, f.expiry()),
    ),
  );
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const winner = results[0].status === "fulfilled" ? "first" : "second";
  assert.equal(await text(await f.storage.getFileStream("file", user)), winner);
  const sentinel = f.storage.prefix.replace("/draft_revision/", "/published_revision/") + "file";
  await f.bucket.put(sentinel, "published");
  f.advance(60001);
  assert.equal(await f.storage.fileExists("file", user), true);
  await assert.rejects(f.storage.getFileStream("file", user), /unavailable/);
  await assert.rejects(f.storage.getFileStats("file", user), /unavailable/);
  const [expired] = await f.storage.listFiles();
  await f.storage.deleteFile(expired.filename, expired.ownedByUserId);
  assert.deepEqual(await f.storage.listFiles(), []);
  assert.equal(await (await f.bucket.get(sentinel)).text(), "published");
});
test("upstream TemporaryFileManager uses scoped permissions, uploads and expiration cleanup", async (t) => {
  const f = await fixture(t);
  const manager = new TemporaryFileManager(
    f.storage,
    { temporaryFileLifetime: 60000 },
    h5pAuthoringPermissions(scope),
  );
  const filename = await manager.addFile("cover.png", Readable.from(["image bytes"]), user);
  assert.equal(await text(await manager.getFileStream(filename, user)), "image bytes");
  await assert.rejects(manager.getFileStream(filename, { ...user, id: "other" }));
  await f.bucket.put(f.storage.prefix + filename, "expired", {
    customMetadata: { expiresAt: String(Date.now() - 1) },
  });
  const otherKey = f.storage.prefix.replace("/draft_revision/", "/draft_other/") + filename;
  await f.bucket.put(otherKey, "other draft", {
    customMetadata: { expiresAt: String(Date.now() - 1) },
  });
  await manager.cleanUp();
  assert.equal(await f.storage.fileExists(filename, user), false);
  assert.equal(await (await f.bucket.get(otherKey)).text(), "other draft");
});

test("temporary listing follows actual R2 cursors beyond one page and retains expiry metadata", async (t) => {
  const f = await fixture(t),
    expiresAt = f.expiry().getTime();
  for (let offset = 0; offset < 1001; offset += 100)
    await Promise.all(
      Array.from({ length: Math.min(100, 1001 - offset) }, (_, index) =>
        f.bucket.put(f.storage.prefix + `file-${String(offset + index).padStart(4, "0")}`, "x", {
          customMetadata: { expiresAt: String(expiresAt) },
        }),
      ),
    );
  const files = await f.storage.listFiles(user);
  assert.equal(files.length, 1001);
  assert.equal(files[1000].filename, "file-1000");
  assert.ok(
    files.every((file) => file.ownedByUserId === user.id && file.expiresAt.getTime() === expiresAt),
  );
});
