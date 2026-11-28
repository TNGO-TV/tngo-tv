import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink } from "node:fs/promises";
import { resolve, join } from "node:path";
import { stageH5pAssets } from "../scripts/lib/h5p-asset-release.mjs";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function fixture(t) {
  const scratch = resolve(".sites-runtime/h5p-asset-tests");
  await mkdir(scratch, { recursive: true });
  const root = await mkdtemp(join(scratch, "release-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const sourceRoot = join(root, "sources"),
    archiveRoot = join(root, "archives");
  await mkdir(sourceRoot);
  await mkdir(archiveRoot);
  const lock = { schema: 1, coreApiVersion: { major: 1, minor: 27 }, sources: {} };
  for (const name of [
    "H5P.CoursePresentation",
    "H5P.QuestionSet",
    "H5P.InteractiveVideo",
    "core",
    "editor",
  ]) {
    const framework = ["core", "editor"].includes(name),
      id = framework ? name : name + "-1.0";
    const dir = join(sourceRoot, id);
    await mkdir(dir);
    const archive = Buffer.from(`pinned archive fixture ${id}`);
    await writeFile(join(archiveRoot, id + ".zip"), archive);
    const source = {
      kind: framework ? "framework" : "library",
      directory: id,
      repository: "h5p/fixture",
      commit: "a".repeat(40),
      archive: id + ".zip",
      archiveSha256: hash(archive),
    };
    if (framework) {
      source.version = "1.0.0";
      source.requiredFiles = ["runtime.js"];
    } else {
      source.metadata = {
        machineName: name,
        majorVersion: 1,
        minorVersion: 0,
        patchVersion: 0,
        title: name,
        runnable: 1,
        preloadedJs: [{ path: "runtime.js" }],
      };
      await writeFile(join(dir, "library.json"), JSON.stringify(source.metadata));
      await writeFile(join(dir, "semantics.json"), "[]");
    }
    await writeFile(join(dir, "runtime.js"), "/* synthetic release packaging fixture */");
    await writeFile(join(dir, "LICENSE.txt"), "Fixture license");
    await writeFile(join(dir, "package-lock.json"), "{}");
    await mkdir(join(dir, "node_modules"));
    await writeFile(join(dir, "node_modules/dependency.js"), "must not ship");
    lock.sources[id] = source;
  }
  const stage = (output = "output", value = lock) =>
    stageH5pAssets({ lock: value, sourceRoot, archiveRoot, output: join(root, output) });
  return { root, sourceRoot, archiveRoot, lock, stage };
}

test("local H5P assets stage deterministically with exact emitted hashes, notices and no development dependencies", async (t) => {
  const f = await fixture(t),
    first = await f.stage(),
    second = await f.stage("second");
  assert.equal(first.id, second.id);
  assert.equal(first.libraryCount, 3);
  const release = JSON.parse(await readFile(join(f.root, "output/release.json"), "utf8"));
  for (const [id, entry] of Object.entries(release.libraries)) {
    assert.equal(entry.files["package-lock.json"], undefined);
    assert.equal(entry.files["node_modules/dependency.js"], undefined);
    assert.ok(entry.files["LICENSE.txt"]);
    for (const [file, asset] of Object.entries(entry.files)) {
      const bytes = await readFile(
        join(f.root, "output/objects/academy/h5p/libraries", release.id, id, file),
      );
      assert.equal(bytes.length, asset.size);
      assert.equal(hash(bytes), asset.sha256);
    }
  }
  await assert.rejects(f.stage(), /EEXIST/);
});
test("archive substitutions and source metadata changes cannot be staged under pinned identities", async (t) => {
  const f = await fixture(t);
  await writeFile(join(f.archiveRoot, "core.zip"), "different archive");
  await assert.rejects(f.stage(), /archive integrity/);
  const g = await fixture(t);
  await writeFile(join(g.sourceRoot, "H5P.QuestionSet-1.0/library.json"), "{}");
  await assert.rejects(g.stage(), /metadata differs/);
});
test("missing browser bundles, framework scripts and interaction dependencies fail before output exists", async (t) => {
  const f = await fixture(t);
  await rm(join(f.sourceRoot, "core/runtime.js"));
  await assert.rejects(f.stage(), /framework asset missing/);
  const g = await fixture(t);
  await rm(join(g.sourceRoot, "H5P.QuestionSet-1.0/runtime.js"));
  await assert.rejects(g.stage(), /browser bundle missing/);
  const h = await fixture(t);
  await writeFile(
    join(h.sourceRoot, "H5P.QuestionSet-1.0/semantics.json"),
    JSON.stringify([{ type: "library", options: ["H5P.Uninstalled 1.0"] }]),
  );
  await assert.rejects(h.stage(), /interaction library missing/);
  await assert.rejects(readFile(join(h.root, "output/release.json")), /ENOENT/);
});
test("source symlinks, paths outside the staging roots and unsupported core versions are rejected", async (t) => {
  const f = await fixture(t);
  await symlink("../editor/runtime.js", join(f.sourceRoot, "core/link.js"));
  await assert.rejects(f.stage(), /Unsafe H5P source path/);
  const g = await fixture(t),
    traversal = structuredClone(g.lock);
  traversal.sources.core.directory = "../outside";
  await assert.rejects(g.stage("bad-path", traversal), /Invalid pinned/);
  const newer = structuredClone(g.lock);
  newer.coreApiVersion.minor = 28;
  await assert.rejects(g.stage("newer", newer), /Invalid H5P source lock/);
});
