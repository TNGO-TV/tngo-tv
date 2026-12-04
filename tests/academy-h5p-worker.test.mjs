import { fixtureLoggerPlugin } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { builtinModules } from "node:module";
import { build } from "esbuild";
import { createWorker, scriptManifest } from "./support/miniflare.mjs";
import sharp from "sharp";
import {
  compileH5pValidators,
  transformH5pWorkerSource,
  h5pCrc32Source,
} from "../build/h5p-worker-compat.mjs";

test(
  "actual H5P editor constructs and validates metadata in workerd with runtime code generation forbidden",
  { timeout: 120000 },
  async () => {
    const image = await sharp({
      create: { width: 64, height: 36, channels: 3, background: "#ffffff" },
    })
      .png()
      .toBuffer();
    const descriptor = {
      id: "a".repeat(64),
      libraries: {
        "H5P.QuestionSet-1.20": {
          metadata: {
            machineName: "H5P.QuestionSet",
            majorVersion: 1,
            minorVersion: 20,
            patchVersion: 31,
            title: "Question Set",
            runnable: 1,
          },
          files: {
            "semantics.json": { size: 2, sha256: createHash("sha256").update("[]").digest("hex") },
          },
        },
      },
    };
    const builtin = new Set(builtinModules.map((name) => name.replace(/^node:/, "")));
    const result = await build({
      stdin: {
        resolveDir: process.cwd(),
        contents: `
    import {createAcademyH5pEditor} from './lib/server/academy-h5p-editor';
    import {Buffer} from 'node:buffer';
    import {inspectChannelArtwork} from './lib/server/channel-artwork';
    import {crc32} from 'virtual:tngo-h5p-crc-test';
    export default {async fetch(request,env) {
      await env.BUCKET.put('academy/h5p/libraries/'+ 'a'.repeat(64)+'/H5P.QuestionSet-1.20/semantics.json','[]');
      const {editor,user,commit}=await createAcademyH5pEditor(env.BUCKET,{accountUserId:'instructor'},'draft_worker',${JSON.stringify(descriptor)},{etag:null});
      const model=await editor.render('lesson','en',user);
      const image=Buffer.from(${JSON.stringify(image.toString("base64"))},'base64');
      const inspected=inspectChannelArtwork(image);
      const uploaded=await editor.saveContentFile('lesson',{name:'image',type:'image'},{data:image,mimetype:'image/png',name:'image.png',size:image.length},user);
      const chunks=[];for await(const chunk of await editor.temporaryStorage.getFileStream(uploaded.path.slice(0,-4),user))chunks.push(chunk);
      const privateImage=uploaded.width===64&&uploaded.height===36&&inspected?.mimeType==='image/png'&&Buffer.concat(chunks).equals(image);
      await editor.saveOrUpdateContent(undefined,{}, {title:'Private Worker draft'}, 'H5P.QuestionSet 1.20',user);
      const saved=await commit();
      const atomicSave=Boolean(saved.etag)&&Boolean(await env.BUCKET.head('academy/h5p/org_tngo/course/lesson/draft_worker/manifest.json'));
      let runtimeCompilationBlocked = false;
      try { new Function('return 1')(); } catch { runtimeCompilationBlocked = true; }
      return Response.json({constructed: Boolean(editor.contentManager), runtimeCompilationBlocked, privateImage, atomicSave, offline:editor.config.fetchingDisabled===1&&editor.config.contentHubEnabled===false&&editor.config.setFinishedEnabled===false&&model.integration.user===undefined&&model.integration.hubIsEnabled===false, scopedScripts:model.scripts.every(url=>url.startsWith('/api/academy-studio/h5p/draft_worker/')),
        valid: editor.contentMetadataValidator({title: 'Title'}), invalid: editor.contentMetadataValidator({}),
        crc: crc32('123456789'), incrementalCrc: crc32('56789', crc32('1234'))});
    }};`,
      },
      bundle: true,
      platform: "node",
      format: "esm",
      write: false,
      banner: {
        js: 'import {createRequire} from "node:module"; const require=createRequire("file:///h5p.js");',
      },
      plugins: [
        fixtureLoggerPlugin,
        {
          name: "actual-h5p-worker-test",
          setup(bundle) {
            bundle.onResolve({ filter: /^\.\/academy-h5p-drafts$/ }, (args) =>
              args.importer.endsWith("/academy-h5p-editor.ts")
                ? { path: "authorize", namespace: "draft-auth-fixture" }
                : null,
            );
            bundle.onLoad({ filter: /.*/, namespace: "draft-auth-fixture" }, () => ({
              contents:
                "export async function authorizeH5pDraft(){return {id:'draft_worker',organization_id:'org_tngo',course_id:'course',lesson_id:'lesson',release_id:'a'.repeat(64),main_library:'H5P.QuestionSet'};}",
            }));
            bundle.onResolve({ filter: /^@node-rs\/crc32$|^virtual:tngo-h5p-crc-test$/ }, () => ({
              path: "crc",
              namespace: "h5p-crc",
            }));
            bundle.onLoad({ filter: /.*/, namespace: "h5p-crc" }, () => ({
              contents: h5pCrc32Source,
              resolveDir: process.cwd(),
              loader: "js",
            }));
            bundle.onResolve({ filter: /.*/ }, (args) =>
              builtin.has(args.path.replace(/^node:/, ""))
                ? { path: "node:" + args.path.replace(/^node:/, ""), external: true }
                : null,
            );
            bundle.onResolve({ filter: /^virtual:tngo-h5p-validators$/ }, () => ({
              path: "validators",
              namespace: "h5p",
            }));
            bundle.onLoad({ filter: /.*/, namespace: "h5p" }, async () => ({
              contents: await compileH5pValidators(),
              loader: "js",
            }));
            bundle.onLoad(
              { filter: /h5p-server\/build\/src\/(H5PEditor|PackageValidator)\.js$/ },
              async (args) => ({
                contents: transformH5pWorkerSource(await readFile(args.path, "utf8"), args.path),
                loader: "js",
              }),
            );
          },
        },
      ],
    });
    // This is the newest date supported by the installed local runtime, not a
    // change to the application's production compatibility settings.
    const runtime = createWorker({
      manifest: scriptManifest(result.outputFiles[0].text),
      compatibilityDate: "2026-05-22",
      compatibilityFlags: ["nodejs_compat"],
      env: { BUCKET: { type: "r2", name: "BUCKET" } },
    });
    try {
      const response = await runtime.dispatchFetch("http://localhost/");
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        constructed: true,
        runtimeCompilationBlocked: true,
        privateImage: true,
        atomicSave: true,
        offline: true,
        scopedScripts: true,
        valid: true,
        invalid: false,
        crc: 0xcbf43926,
        incrementalCrc: 0xcbf43926,
      });
    } finally {
      await runtime.dispose();
    }
  },
);

test("H5P compatibility transform fails closed when the upstream validator layout changes", () => {
  assert.throws(
    () =>
      transformH5pWorkerSource(
        "changed upstream constructor",
        "/node_modules/@lumieducation/h5p-server/build/src/H5PEditor.js",
      ),
    /source changed/,
  );
  assert.equal(transformH5pWorkerSource("untouched", "/app/page.tsx"), null);
});
