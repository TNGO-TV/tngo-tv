import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { fixture, principal, release } from "./support/academy-h5p-fixture.mjs";
const png = await sharp({ create: { width: 64, height: 36, channels: 3, background: "#ffffff" } })
  .png()
  .toBuffer();
const uber = "H5P.QuestionSet 1.20";
const manifestKey = (f) => `academy/h5p/org_tngo/course/lesson/${f.draft.id}/manifest.json`;
const create = (f, options, descriptor = release) =>
  f.createAcademyH5pEditor(f.bucket, principal, f.draft.id, descriptor, options);
const save = (capability, text, id) =>
  capability.editor.saveOrUpdateContent(id, { text }, { title: "Draft" }, uber, capability.user);
async function imageRelease(f) {
  const value = structuredClone(release),
    body = JSON.stringify([
      { name: "text", type: "text", label: "Text" },
      { name: "image1", type: "image", label: "Image", optional: true },
      { name: "image2", type: "image", label: "Image", optional: true },
    ]);
  value.libraries["H5P.QuestionSet-1.20"].files["semantics.json"] = {
    size: Buffer.byteLength(body),
    sha256: createHash("sha256").update(body).digest("hex"),
  };
  await f.bucket.put(`academy/h5p/libraries/${value.id}/H5P.QuestionSet-1.20/semantics.json`, body);
  return value;
}
const image = async (capability) =>
  capability.editor.saveContentFile(
    "lesson",
    { name: "image", type: "image" },
    { data: png, name: "image.png", mimetype: "image/png", size: png.length },
    capability.user,
  );
const file = (uploaded) => ({
  path: uploaded.path,
  mime: uploaded.mime,
  width: uploaded.width,
  height: uploaded.height,
});

test("competing first saves stay private until exactly one conditional manifest commit succeeds", async (t) => {
  const f = await fixture(t),
    first = await create(f, { etag: null }),
    second = await create(f, { etag: null });
  await Promise.all([save(first, "First"), save(second, "Second")]);
  assert.equal(await f.bucket.head(manifestKey(f)), null);
  assert.equal(await first.editor.contentStorage.contentExists("lesson"), true);
  const commits = await Promise.allSettled([first.commit(), second.commit()]);
  assert.equal(commits.filter((result) => result.status === "fulfilled").length, 1);
  const conflict = commits.find((result) => result.status === "rejected").reason;
  assert.ok(conflict instanceof f.H5pDraftConflictError);
  const reader = await create(f);
  assert.equal(
    (await reader.editor.getContent("lesson", reader.user)).params.params.text,
    commits[0].status === "fulfilled" ? "First" : "Second",
  );
  const winner = commits[0].status === "fulfilled" ? first : second;
  await assert.rejects(winner.commit(), /No pending/);
  assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM lesson_progress").get().n, 0);
});
test("stale concurrent updates cannot replace a newer private lesson manifest", async (t) => {
  const f = await fixture(t),
    original = await create(f);
  await save(original, "Original");
  const etag = (await f.bucket.head(manifestKey(f))).etag;
  const first = await create(f, { etag }),
    second = await create(f, { etag });
  await Promise.all([
    save(first, "First update", "lesson"),
    save(second, "Stale update", "lesson"),
  ]);
  const committed = await first.commit();
  assert.notEqual(committed.etag, etag);
  await assert.rejects(second.commit(), (error) => error instanceof f.H5pDraftConflictError);
  const reader = await create(f);
  assert.equal(
    (await reader.editor.getContent("lesson", reader.user)).params.params.text,
    "First update",
  );
});
test("upstream attachment copy failure cannot replace the previous saved manifest or lose its temporary upload", async (t) => {
  const f = await fixture(t),
    descriptor = await imageRelease(f),
    original = await create(f, undefined, descriptor);
  await save(original, "Original");
  const before = await (await f.bucket.get(manifestKey(f))).text(),
    etag = (await f.bucket.head(manifestKey(f))).etag;
  const staged = await create(f, { etag }, descriptor),
    uploaded = await image(staged);
  await assert.rejects(
    staged.editor.saveOrUpdateContent(
      "lesson",
      {
        text: "Broken update",
        image1: file(uploaded),
        image2: { ...file(uploaded), path: "images/missing.png#tmp" },
      },
      { title: "Draft" },
      uber,
      staged.user,
    ),
  );
  assert.equal(await (await f.bucket.get(manifestKey(f))).text(), before);
  assert.equal((await f.bucket.head(manifestKey(f))).etag, etag);
  await assert.rejects(staged.commit(), /No pending/);
  assert.equal(
    await staged.editor.temporaryStorage.fileExists(uploaded.path.slice(0, -4), staged.user),
    true,
  );
});
test("successful saves commit attachments first and retain old/private and temporary bytes until session cleanup", async (t) => {
  const f = await fixture(t),
    descriptor = await imageRelease(f),
    original = await create(f, undefined, descriptor),
    oldImage = await image(original);
  await original.editor.saveOrUpdateContent(
    undefined,
    { text: "Original", image1: file(oldImage) },
    { title: "Draft" },
    uber,
    original.user,
  );
  const etag = (await f.bucket.head(manifestKey(f))).etag,
    staged = await create(f, { etag }, descriptor),
    uploaded = await image(staged);
  await staged.editor.saveOrUpdateContent(
    "lesson",
    { text: "Updated", image1: file(uploaded) },
    { title: "Draft" },
    uber,
    staged.user,
  );
  assert.equal(
    (await original.editor.getContent("lesson", original.user)).params.params.text,
    "Original",
  );
  assert.equal(
    await original.editor.contentStorage.fileExists("lesson", uploaded.path.slice(0, -4)),
    true,
  );
  await staged.commit();
  assert.equal(
    (await original.editor.getContent("lesson", original.user)).params.params.text,
    "Updated",
  );
  assert.equal(
    await original.editor.contentStorage.fileExists("lesson", oldImage.path.slice(0, -4)),
    true,
  );
  assert.equal(
    await staged.editor.temporaryStorage.fileExists(uploaded.path.slice(0, -4), staged.user),
    true,
  );
  const key = `academy/h5p/org_tngo/course/lesson/${f.draft.id}/temporary/instructor/${uploaded.path.slice(0, -4)}`;
  await f.bucket.put(key, png, { customMetadata: { expiresAt: "1" } });
  await staged.editor.temporaryStorage.deleteFile(uploaded.path.slice(0, -4), staged.user.id);
  assert.equal(await f.bucket.head(key), null);
});

test("upstream swallowed copy errors become failed saves and cannot commit a cleared image reference", async (t) => {
  const f = await fixture(t),
    descriptor = await imageRelease(f),
    original = await create(f, undefined, descriptor);
  await save(original, "Original");
  const etag = (await f.bucket.head(manifestKey(f))).etag;
  const failing = new Proxy(f.bucket, {
    get(target, key) {
      if (key === "put")
        return (path, ...args) => {
          if (path.includes("/files/")) throw new Error("Injected attachment copy failure");
          return target.put(path, ...args);
        };
      const value = target[key];
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const staged = await f.createAcademyH5pEditor(failing, principal, f.draft.id, descriptor, {
      etag,
    }),
    uploaded = await image(staged);
  await assert.rejects(
    staged.editor.saveOrUpdateContent(
      "lesson",
      { text: "Lost image", image1: file(uploaded) },
      { title: "Draft" },
      uber,
      staged.user,
    ),
    /attachments/,
  );
  await assert.rejects(staged.commit(), /No pending/);
  assert.equal(
    (await original.editor.getContent("lesson", original.user)).params.params.text,
    "Original",
  );
  assert.equal((await f.bucket.head(manifestKey(f))).etag, etag);
  assert.equal(
    await staged.editor.temporaryStorage.fileExists(uploaded.path.slice(0, -4), staged.user),
    true,
  );
});
test("draft saves reject external media, unselected provider widgets and cyclic parameter objects before commit", async (t) => {
  const f = await fixture(t);
  const inputs = [
    { video: { files: [{ path: "", mime: "video/youtube" }] } },
    { image: { path: "https://unselected.invalid/media.png" } },
    { widget: { library: "H5P.TwitterUserFeed 1.0", params: {} } },
  ];
  const cyclic = {};
  cyclic.self = cyclic;
  inputs.push(cyclic);
  for (const parameters of inputs) {
    const staged = await create(f, { etag: null });
    await assert.rejects(
      staged.editor.saveOrUpdateContent(
        undefined,
        parameters,
        { title: "Draft" },
        uber,
        staged.user,
      ),
      /attachments/,
    );
    await assert.rejects(staged.commit(), /No pending/);
  }
  assert.equal(await f.bucket.head(manifestKey(f)), null);
});
