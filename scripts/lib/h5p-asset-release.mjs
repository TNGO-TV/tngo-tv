import { createHash } from "node:crypto";
import { readFile, readdir, lstat, mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const pathSafe = (path) =>
  typeof path === "string" &&
  path.length <= 512 &&
  !/[\\%\x00-\x1f\x7f]/.test(path) &&
  path.split("/").every((p) => p && p !== "." && p !== "..");
const sourceId = /^[A-Za-z][A-Za-z0-9_.-]{0,150}$/;
const canonical = (value) =>
  JSON.stringify(
    value && typeof value === "object"
      ? Array.isArray(value)
        ? value.map((v) => JSON.parse(canonical(v)))
        : Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((k) => [k, JSON.parse(canonical(value[k]))]),
          )
      : value,
  );
const ignoredDirectory =
  /^(?:node_modules|\.git|\.github|src|test|tests|examples|demo|docs|coverage)$/;
const runtimeFile = (path) =>
  !/(?:^|\/)(?:package(?:-lock)?\.json|(?:webpack|babel|eslint|tsconfig|bender-runner|build-config)[^/]*|.*\.map)$/.test(
    path,
  ) &&
  (/\.(?:js|css|json|svg|png|jpe?g|gif|webp|eot|ttf|otf|woff2?|wasm|wav|ogg|mp3|txt|md)$/i.test(
    path,
  ) ||
    /(?:^|\/)(?:LICEN[CS]E|COPYING|NOTICE)(?:\..*)?$/i.test(path));

/** Package trusted, locally built upstream sources. This has no network client,
 * credentials, cloud binding or upload operation. Archives are pinned separately
 * from generated bundles; the caller must build those exact sources with their
 * original lockfiles before staging. The emitted bytes are hashed again here.
 */
export async function stageH5pAssets({ lock, sourceRoot, archiveRoot, output }) {
  if (
    lock.schema !== 1 ||
    lock.coreApiVersion?.major !== 1 ||
    lock.coreApiVersion?.minor !== 27 ||
    !lock.sources ||
    Object.keys(lock.sources).length > 258
  )
    throw new Error("Invalid H5P source lock");
  sourceRoot = resolve(sourceRoot);
  archiveRoot = resolve(archiveRoot);
  output = resolve(output);
  if (output === sourceRoot || output.startsWith(sourceRoot + "/"))
    throw new Error("Output must be outside source tree");
  const libraries = {},
    framework = {},
    objects = [];
  let totalBytes = 0,
    count = 0;
  for (const [id, source] of Object.entries(lock.sources).sort(([a], [b]) => a.localeCompare(b))) {
    if (
      !sourceId.test(id) ||
      !sourceId.test(source.directory) ||
      !sourceId.test(source.archive) ||
      !/^[a-f0-9]{40}$/.test(source.commit) ||
      !/^[a-f0-9]{64}$/.test(source.archiveSha256) ||
      !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(source.repository)
    )
      throw new Error("Invalid pinned H5P source");
    const archivePath = join(archiveRoot, source.archive);
    if (
      !(await lstat(archivePath)).isFile() ||
      hash(await readFile(archivePath)) !== source.archiveSha256
    )
      throw new Error("H5P source archive integrity mismatch");
    const directory = join(sourceRoot, source.directory);
    if (!(await lstat(directory)).isDirectory())
      throw new Error("H5P source must be a real directory");
    const files = {},
      pending = [];
    async function walk(relative = "") {
      for (const entry of (await readdir(join(directory, relative), { withFileTypes: true })).sort(
        (a, b) => a.name.localeCompare(b.name),
      )) {
        const file = relative ? relative + "/" + entry.name : entry.name;
        if (!pathSafe(file) || entry.isSymbolicLink()) throw new Error("Unsafe H5P source path");
        if (entry.isDirectory()) {
          if (!ignoredDirectory.test(entry.name) && !entry.name.startsWith(".")) await walk(file);
          continue;
        }
        if (!entry.isFile() || !runtimeFile(file) || entry.name.startsWith(".")) continue;
        const bytes = await readFile(join(directory, file));
        if (
          bytes.length > 16 * 1024 * 1024 ||
          ++count > 10000 ||
          (totalBytes += bytes.length) > 128 * 1024 * 1024
        )
          throw new Error("H5P asset release exceeds bounds");
        files[file] = { size: bytes.length, sha256: hash(bytes) };
        pending.push({ file, bytes });
      }
    }
    await walk();
    let prefix;
    if (source.kind === "library") {
      const metadata = JSON.parse(await readFile(join(directory, "library.json"), "utf8"));
      if (
        canonical(metadata) !== canonical(source.metadata) ||
        id !== `${metadata.machineName}-${metadata.majorVersion}.${metadata.minorVersion}`
      )
        throw new Error("H5P source metadata differs from lock");
      if (
        metadata.coreApi &&
        (metadata.coreApi.majorVersion !== 1 || metadata.coreApi.minorVersion > 27)
      )
        throw new Error("Unsupported H5P core API");
      if (metadata.runnable && !files["semantics.json"]) throw new Error("H5P semantics missing");
      for (const asset of [...(metadata.preloadedJs ?? []), ...(metadata.preloadedCss ?? [])]) {
        if (!pathSafe(asset.path) || !Object.hasOwn(files, asset.path))
          throw new Error("H5P browser bundle missing");
      }
      libraries[id] = { metadata, files };
      prefix = id;
    } else {
      if (source.kind !== "framework" || !["core", "editor"].includes(id) || !source.version)
        throw new Error("Invalid H5P framework source");
      for (const file of source.requiredFiles ?? [])
        if (!pathSafe(file) || !Object.hasOwn(files, file))
          throw new Error("Required H5P framework asset missing");
      framework[id] = { version: source.version, files };
      prefix = `framework/${id}`;
    }
    for (const object of pending) objects.push({ ...object, path: `${prefix}/${object.file}` });
  }
  if (!framework.core || !framework.editor) throw new Error("H5P framework assets missing");
  for (const { metadata } of Object.values(libraries)) {
    for (const dependency of [
      ...(metadata.preloadedDependencies ?? []),
      ...(metadata.editorDependencies ?? []),
      ...(metadata.dynamicDependencies ?? []),
    ]) {
      if (
        !Object.hasOwn(
          libraries,
          `${dependency.machineName}-${dependency.majorVersion}.${dependency.minorVersion}`,
        )
      )
        throw new Error("H5P dependency missing");
    }
  }
  for (const object of objects.filter((object) => object.file === "semantics.json")) {
    function checkSemantics(value) {
      if (Array.isArray(value)) {
        for (const entry of value) checkSemantics(entry);
        return;
      }
      if (!value || typeof value !== "object") return;
      if (value.type === "library")
        for (const option of value.options ?? []) {
          const match = /^([A-Za-z][A-Za-z0-9_.-]*) (\d+)\.(\d+)$/.exec(option);
          if (!match || !Object.hasOwn(libraries, `${match[1]}-${match[2]}.${match[3]}`))
            throw new Error("H5P interaction library missing");
        }
      for (const entry of Object.values(value)) checkSemantics(entry);
    }
    checkSemantics(JSON.parse(object.bytes.toString("utf8")));
  }
  for (const name of ["H5P.CoursePresentation", "H5P.QuestionSet", "H5P.InteractiveVideo"]) {
    if (
      Object.values(libraries).filter((entry) => entry.metadata.machineName === name).length !== 1
    )
      throw new Error("A single pinned library for each lesson type is required");
  }
  const payload = {
    coreApiVersion: lock.coreApiVersion,
    sourceLockSha256: hash(canonical(lock)),
    libraries,
    framework,
  };
  const id = hash(canonical(payload));
  const release = { id, ...payload };
  // Exclusive output prevents accidentally replacing a previously reviewed release.
  await mkdir(output, { recursive: false });
  for (const object of objects) {
    const destination = join(output, "objects/academy/h5p/libraries", id, object.path);
    await mkdir(resolve(destination, ".."), { recursive: true });
    await writeFile(destination, object.bytes, { flag: "wx" });
  }
  await writeFile(join(output, "release.json"), JSON.stringify(release, null, 2) + "\n", {
    flag: "wx",
  });
  return {
    id,
    libraryCount: Object.keys(libraries).length,
    assetCount: count,
    bytes: totalBytes,
    output,
  };
}
