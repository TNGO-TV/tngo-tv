import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import { resolve, join } from "node:path";
import yazl from "yazl";
import { extractH5pSource } from "../scripts/lib/h5p-source-archive.mjs";
async function archive(entries) {
  const zip = new yazl.ZipFile(),
    chunks = [];
  const finished = new Promise((resolve, reject) => {
    zip.outputStream.on("data", (chunk) => chunks.push(chunk));
    zip.outputStream.on("end", () => resolve(Buffer.concat(chunks)));
    zip.outputStream.on("error", reject);
  });
  for (const entry of entries)
    zip.addBuffer(Buffer.from(entry.body ?? "source"), entry.path, entry.options);
  zip.end();
  return finished;
}
async function scratch(t) {
  const root = resolve(".sites-runtime/h5p-source-tests");
  await mkdir(root, { recursive: true });
  const dir = await mkdtemp(join(root, "extract-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
test("pinned upstream source extraction preserves nested files and lockfile bytes exactly", async (t) => {
  const dir = await scratch(t),
    lock = '{"lockfileVersion":3}\n';
  const bytes = await archive([
    { path: "repo-commit/package-lock.json", body: lock },
    { path: "repo-commit/js/library.js", body: "/* source */" },
  ]);
  const receipt = await extractH5pSource(bytes, join(dir, "source"));
  assert.equal(receipt.files, 2);
  assert.equal(await readFile(join(dir, "source/package-lock.json"), "utf8"), lock);
  assert.equal(await readFile(join(dir, "source/js/library.js"), "utf8"), "/* source */");
  await assert.rejects(extractH5pSource(bytes, join(dir, "source")), /EEXIST/);
});
test("source archives reject mixed roots, duplicate paths and Unix symlinks", async (t) => {
  const dir = await scratch(t);
  const fixtures = [
    [{ path: "first/file.js" }, { path: "other/file.js" }],
    [{ path: "repo/file.js" }, { path: "repo/file.js" }],
    [{ path: "repo/link.js", body: "../private", options: { mode: 0o120777 } }],
  ];
  for (const [index, entries] of fixtures.entries())
    await assert.rejects(
      extractH5pSource(await archive(entries), join(dir, "bad-" + index)),
      /H5P source archive/,
    );
});
test("source extraction rejects traversal names and oversized decompression before writing an entry", async (t) => {
  const dir = await scratch(t);
  const normal = await archive([{ path: "repo/xx/file.js" }]);
  const traversal = Buffer.from(
    normal.toString("latin1").replaceAll("repo/xx/file.js", "repo/../file.js"),
    "latin1",
  );
  await assert.rejects(
    extractH5pSource(traversal, join(dir, "traversal")),
    /invalid relative path|Unsafe H5P/,
  );
  const oversized = await archive([
    { path: "repo/large.js", body: Buffer.alloc(16 * 1024 * 1024 + 1) },
  ]);
  await assert.rejects(extractH5pSource(oversized, join(dir, "oversized")), /Unsafe H5P/);
  await assert.rejects(readFile(join(dir, "oversized/large.js")), /ENOENT/);
});
