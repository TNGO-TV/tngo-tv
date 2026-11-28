import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { Readable } from "node:stream";
import { createHash } from "node:crypto";
import { createWorker, scriptManifest } from "../../tests/support/miniflare.mjs";
import EditorModule from "@lumieducation/h5p-server/build/src/H5PEditor.js";
import ConfigModule from "@lumieducation/h5p-server/build/src/implementation/H5PConfig.js";
import InstalledModule from "@lumieducation/h5p-server/build/src/InstalledLibrary.js";
import {
  ContentPermission,
  TemporaryFilePermission,
} from "@lumieducation/h5p-server/build/src/types.js";
import { d1Fixture, loadD1Module } from "../../tests/support/academy-d1-fixture.mjs";

const directory = process.argv[2],
  reportPath = process.argv[3];
if (!directory || !reportPath)
  throw new Error("Usage: node scripts/acceptance/h5p-staged-release.mjs STAGED_DIR REPORT.json");
const root = resolve(directory),
  release = JSON.parse(await readFile(join(root, "release.json"), "utf8"));
const cleanup = [],
  lifecycle = {
    after(fn) {
      cleanup.push(fn);
    },
  };
const H5PEditor = EditorModule.default ?? EditorModule,
  H5PConfig = ConfigModule.default ?? ConfigModule,
  InstalledLibrary = InstalledModule.default ?? InstalledModule;
try {
  const f = await d1Fixture(lifecycle);
  const content = await loadD1Module("lib/server/academy-h5p-content-storage.ts", { Readable });
  const attachments = await loadD1Module("lib/server/academy-h5p-save-attachments.ts", content);
  const atomic = await loadD1Module("lib/server/academy-h5p-atomic-storage.ts", content);
  const temporary = await loadD1Module("lib/server/academy-h5p-temporary-storage.ts", {
    Readable,
    Buffer,
    ...content,
  });
  const libraries = await loadD1Module("lib/server/academy-h5p-library-storage.ts", {
    Readable,
    Buffer,
    InstalledLibrary,
    ...content,
  });
  const permissions = await loadD1Module("lib/server/academy-h5p-permissions.ts", {
    ContentPermission,
    TemporaryFilePermission,
  });
  class AcademyStudioInputError extends Error {}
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
  const { createAcademyH5pEditor } = await loadD1Module("lib/server/academy-h5p-editor.ts", {
    H5PEditor,
    H5PConfig,
    AcademyStudioInputError,
    ...content,
    ...attachments,
    ...atomic,
    ...temporary,
    ...libraries,
    ...permissions,
    ...drafts,
  });
  // An isolated local R2 binding only. No production identity or credentials.
  const runtime = createWorker({
    manifest: scriptManifest(
      'export default {fetch(){return new Response("asset verification");}}',
    ),
    env: { BUCKET: { type: "r2", name: "BUCKET" } },
  });
  lifecycle.after(() => runtime.dispose());
  const bucket = await runtime.getR2Bucket("BUCKET");
  const storage = new libraries.H5pR2LibraryStorage(bucket, release);
  let uploaded = 0,
    frameworkAssetsVerified = 0;
  for (const [kind, framework] of Object.entries(release.framework)) {
    assert.ok(["core", "editor"].includes(kind));
    for (const [file, asset] of Object.entries(framework.files)) {
      content.h5pFilePath(file);
      const bytes = await readFile(
        join(root, "objects/academy/h5p/libraries", release.id, "framework", kind, file),
      );
      assert.equal(bytes.length, asset.size);
      assert.equal(createHash("sha256").update(bytes).digest("hex"), asset.sha256);
      frameworkAssetsVerified++;
    }
  }
  for (const [id, library] of Object.entries(release.libraries))
    for (const [file, asset] of Object.entries(library.files)) {
      const key = `academy/h5p/libraries/${release.id}/${id}/${file}`,
        bytes = await readFile(join(root, "objects", key));
      assert.equal(bytes.length, asset.size);
      await bucket.put(key, bytes);
      uploaded++;
    }
  for (const name of await storage.getInstalledLibraryNames())
    for (const file of await storage.listFiles(name)) {
      // Every byte, not just preloaded entrypoints, is checked against its hash.
      for await (const chunk of await storage.getFileStream(name, file)) {
        assert.ok(chunk instanceof Uint8Array, "Expected streamed asset bytes");
      }
    }
  const principal = {
    actor: "instructor@example.test",
    organizationId: "org_tngo",
    accountUserId: "instructor",
    isOwner: false,
    channels: [{ channelType: "instructor", role: "brand_editor" }],
  };
  const results = [];
  for (const kind of ["slides", "quiz", "video"]) {
    f.raw.prepare("UPDATE lessons SET kind=? WHERE id='lesson'").run(kind);
    const draft = await drafts.createH5pDraft(principal, "course", "lesson", release.id);
    const { editor, user, mainLibrary } = await createAcademyH5pEditor(
      bucket,
      principal,
      draft.id,
      release,
    );
    const data = await editor.getLibraryData(
      mainLibrary.machineName,
      String(mainLibrary.majorVersion),
      String(mainLibrary.minorVersion),
      "en",
    );
    const model = await editor.render("lesson", "en", user);
    for (const url of [...model.scripts, ...model.styles, ...data.javascript, ...data.css]) {
      const path = new URL(url, "http://localhost").pathname.replace(
        `/api/academy-studio/h5p/${draft.id}/`,
        "",
      );
      if (path.startsWith("libraries/")) {
        const key = `academy/h5p/libraries/${release.id}/${path.slice(10)}`;
        assert.ok(await bucket.head(key), `Missing editor dependency ${path}`);
      } else {
        const [group, ...segments] = path.split("/");
        assert.ok(
          release.framework[group]?.files[segments.join("/")],
          `Missing framework dependency ${path}`,
        );
      }
    }
    const catalog = await editor.getContentTypeCache(user, "en");
    assert.ok(
      catalog.libraries.every((library) => library.installed && library.canInstall === false),
    );
    results.push({
      kind,
      mainLibrary,
      semanticsEntries: data.semantics.length,
      scripts: data.javascript.length,
      styles: data.css.length,
      catalogInstalledOnly: true,
    });
  }
  assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM enrolments").get().n, 0);
  assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM lesson_progress").get().n, 0);
  await writeFile(
    resolve(reportPath),
    JSON.stringify(
      {
        releaseId: release.id,
        libraries: Object.keys(release.libraries).length,
        assetsVerified: uploaded,
        frameworkAssetsVerified,
        results,
        scope:
          "Actual upstream semantics, editor dependency graph and framework model against isolated local D1/R2. Browser authoring, learner playback, signed Mux and publication acceptance remain open.",
        productionChanged: false,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(`Verified ${uploaded} library assets and three editor dependency graphs.`);
} finally {
  for (const dispose of cleanup.reverse()) await dispose();
}
