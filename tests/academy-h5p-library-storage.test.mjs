import assert from "node:assert/strict";
import test from "node:test";
import { Readable } from "node:stream";
import { createHash } from "node:crypto";
import { build } from "esbuild";
import { createWorker, scriptManifest } from "./support/miniflare.mjs";
import InstalledModule from "@lumieducation/h5p-server/build/src/InstalledLibrary.js";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";

const InstalledLibrary = InstalledModule.default ?? InstalledModule;
const content = await loadD1Module("lib/server/academy-h5p-content-storage.ts", { Readable });
const { H5pR2LibraryStorage } = await loadD1Module("lib/server/academy-h5p-library-storage.ts", {
  Readable,
  Buffer,
  InstalledLibrary,
  ...content,
});
const name = { machineName: "H5P.QuestionSet", majorVersion: 1, minorVersion: 0 };
const dependency = { machineName: "H5P.Question", majorVersion: 1, minorVersion: 0 };
const bodies = {
  "semantics.json": '[{"name":"question","type":"text"}]',
  "language/en.json": '{"title":"Title"}',
  "library.js": "/* verified library asset */",
};
const hash = (data) => createHash("sha256").update(data).digest("hex");
const release = {
  id: "a".repeat(64),
  libraries: {
    "H5P.QuestionSet-1.0": {
      metadata: {
        ...name,
        patchVersion: 2,
        title: "Question Set",
        runnable: 1,
        preloadedJs: [{ path: "library.js" }],
        preloadedDependencies: [dependency],
        editorDependencies: [dependency],
      },
      files: Object.fromEntries(
        Object.entries(bodies).map(([file, body]) => [
          file,
          { size: Buffer.byteLength(body), sha256: hash(body) },
        ]),
      ),
    },
    "H5P.Question-1.0": {
      metadata: {
        ...dependency,
        patchVersion: 1,
        title: "Question",
        runnable: 0,
        addTo: { editor: ["H5P.QuestionSet"] },
      },
      files: {},
    },
  },
};
async function fixture(t) {
  const runtime = createWorker({
    manifest: scriptManifest(
      'export default { fetch() { return new Response("library asset fixture"); } };',
    ),
    env: { BUCKET: { type: "r2", name: "BUCKET" } },
  });
  t.after(() => runtime.dispose());
  const bucket = await runtime.getR2Bucket("BUCKET"),
    storage = new H5pR2LibraryStorage(bucket, release);
  for (const [file, body] of Object.entries(bodies))
    await bucket.put(storage.prefix + "H5P.QuestionSet-1.0/" + file, body);
  return { bucket, storage };
}
test("immutable R2 library assets implement upstream metadata, semantics, language and dependency queries", async (t) => {
  const { storage } = await fixture(t);
  const library = await storage.getLibrary(name);
  assert.equal(library.compareVersions({ ...name, patchVersion: 2 }), 0);
  assert.equal(library.restricted, false);
  assert.equal(await storage.isInstalled(name), true);
  assert.deepEqual(await storage.getInstalledLibraryNames(name.machineName), [name]);
  assert.deepEqual(await storage.getLanguages(name), ["en"]);
  assert.equal((await storage.getFileAsJson(name, "semantics.json"))[0].name, "question");
  assert.equal(
    (await storage.getFileStats(name, "library.js")).size,
    Buffer.byteLength(bodies["library.js"]),
  );
  let body = "";
  for await (const chunk of await storage.getFileStream(name, "library.js")) {
    assert.ok(Buffer.isBuffer(chunk));
    body += chunk.toString();
  }
  assert.equal(body, bodies["library.js"]);
  assert.equal(await storage.getDependentsCount(dependency), 1);
  assert.equal((await storage.listAddons()).length, 1);
});
test("same-size byte substitution is rejected and private course paths cannot become library assets", async (t) => {
  const { bucket, storage } = await fixture(t);
  await bucket.put(
    storage.prefix + "H5P.QuestionSet-1.0/library.js",
    "x".repeat(Buffer.byteLength(bodies["library.js"])),
  );
  await assert.rejects(storage.getFileAsString(name, "library.js"), /integrity/);
  for (const path of ["../manifest.json", "%2e%2e/secret", "/private", "x\\y"])
    await assert.rejects(storage.getFileAsString(name, path), /path/);
  await assert.rejects(storage.getFileAsString(name, "constructor"), /unavailable/);
  await assert.rejects(storage.getLibrary({ ...name, machineName: "../private" }), /identity/);
  assert.equal(await storage.fileExists(name, "not-in-release.js"), false);
});
test("library installation and metadata mutation are denied and caller mutations cannot change the release snapshot", async (t) => {
  const { bucket, storage } = await fixture(t);
  const before = (await bucket.list()).objects.map((x) => x.key);
  for (const method of [
    "addFile",
    "addLibrary",
    "clearFiles",
    "deleteLibrary",
    "updateAdditionalMetadata",
    "updateLibrary",
  ])
    await assert.rejects(storage[method](name), /validated asset release/);
  assert.deepEqual(
    (await bucket.list()).objects.map((x) => x.key),
    before,
  );
  const library = await storage.getLibrary(name);
  library.preloadedDependencies.push({ machineName: "Other", majorVersion: 1, minorVersion: 0 });
  assert.equal((await storage.getLibrary(name)).preloadedDependencies.length, 1);
  const input = structuredClone(release),
    snapshot = new H5pR2LibraryStorage(bucket, input);
  input.libraries["H5P.QuestionSet-1.0"].files = {};
  assert.equal((await snapshot.listFiles(name)).length, 3);
});
test("release manifests reject unsafe identity, paths, invalid hashes and missing dependencies", () => {
  const withChange = (change) => {
    const value = structuredClone(release);
    change(value);
    return value;
  };
  for (const value of [
    withChange((r) => {
      r.id = "../private";
    }),
    withChange((r) => {
      r.libraries["H5P.QuestionSet-1.0"].files["../secret"] = { size: 0, sha256: hash("") };
    }),
    withChange((r) => {
      r.libraries["H5P.QuestionSet-1.0"].files["library.js"].sha256 = "unverified";
    }),
    withChange((r) => {
      delete r.libraries["H5P.Question-1.0"];
    }),
  ])
    assert.throws(() => new H5pR2LibraryStorage({}, value));
  assert.throws(
    () =>
      new H5pR2LibraryStorage(
        {},
        withChange((r) => {
          r.libraries["H5P.QuestionSet-1.0"].metadata.preloadedJs = [{ path: "unlisted.js" }];
        }),
      ),
    /missing from release/,
  );
});
test("library and temporary adapters execute in workerd with real R2 bindings and runtime evaluation disabled", async (t) => {
  const scope = {
    organizationId: "org_tngo",
    courseId: "course",
    lessonId: "lesson",
    revisionId: "draft_worker",
    userId: "instructor",
  };
  const result = await build({
    stdin: {
      resolveDir: process.cwd(),
      sourcefile: "h5p-adapter-worker.ts",
      contents: `
    import {H5pR2LibraryStorage} from './lib/server/academy-h5p-library-storage';
    import {H5pR2TemporaryStorage} from './lib/server/academy-h5p-temporary-storage';
    import {Readable} from 'node:stream';
    export default {async fetch(request,env){
      const libraries=new H5pR2LibraryStorage(env.BUCKET,${JSON.stringify(release)});
      const temporary=new H5pR2TemporaryStorage(env.BUCKET,${JSON.stringify(scope)});
      const user={id:'instructor',email:'',name:'',type:'local'};
      await temporary.saveFile('upload.txt',Readable.from(['private upload']),user,new Date(Date.now()+60000));
      let upload='';for await(const chunk of await temporary.getFileStream('upload.txt',user))upload+=chunk.toString();
      let evalBlocked=false;try{new Function('return 1')();}catch{evalBlocked=true;}
      return Response.json({library:(await libraries.getLibrary(${JSON.stringify(name)})).machineName,semantics:await libraries.getFileAsJson(${JSON.stringify(name)},'semantics.json'),upload,evalBlocked});
    }};`,
    },
    bundle: true,
    write: false,
    platform: "node",
    format: "esm",
    target: "es2022",
    external: ["node:*"],
  });
  const runtime = createWorker({
    manifest: scriptManifest(result.outputFiles[0].text),
    compatibilityDate: "2026-05-22",
    compatibilityFlags: ["nodejs_compat"],
    env: { BUCKET: { type: "r2", name: "BUCKET" } },
  });
  t.after(() => runtime.dispose());
  const bucket = await runtime.getR2Bucket("BUCKET");
  await bucket.put(
    `academy/h5p/libraries/${release.id}/H5P.QuestionSet-1.0/semantics.json`,
    bodies["semantics.json"],
  );
  const response = await runtime.dispatchFetch("http://local/");
  assert.equal(response.status, 200, await response.clone().text());
  assert.deepEqual(await response.json(), {
    library: name.machineName,
    semantics: [{ name: "question", type: "text" }],
    upload: "private upload",
    evalBlocked: true,
  });
});
