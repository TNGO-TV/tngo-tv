import { fixtureLoggerPlugin } from "./fixture-logger.mjs";
import { readFile, readdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { builtinModules } from "node:module";
import { build } from "esbuild";
import { createWorker, scriptManifest } from "./miniflare.mjs";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import yauzl from "yauzl-promise";
import {
  compileH5pValidators,
  transformH5pWorkerSource,
  h5pCrc32Source,
} from "../../build/h5p-worker-compat.mjs";

/** Real mounted route exports and native authorization. Only the disposable
 * D1/R2 bindings and fixture customer contexts differ from deployment.
 * No editor factory, semantics, permission or authorization function is replaced.
 */
export async function mountedH5pRuntime(t) {
  const state = await mkdtemp(join(tmpdir(), "tngo-h5p-mounted-"));
  t.after(() => rm(state, { recursive: true, force: true }));
  const builtin = new Set(builtinModules.map((name) => name.replace(/^node:/, "")));
  const output = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
    import * as studio from './app/api/academy-studio/h5p/[...path]/route';
    import * as learner from './app/api/academy/learner/courses/[courseId]/lessons/[lessonId]/h5p/[...path]/route';
    import { asCustomer } from './tests/helpers/customer-context.mjs';
    export default {async fetch(incoming) {
      const input=new URL(incoming.url);
      const actor=input.searchParams.get('fixture_actor');
      input.searchParams.delete('fixture_actor');
      const request=new Request(input,incoming);
      return asCustomer(actor+'@tngo.test',actor,()=>dispatch(request),actor==='owner');
    }};
    async function dispatch(request) {
      const url=new URL(request.url),path=url.pathname;
      const selected=/^\\/api\\/academy\\/learner\\/courses\\/([^/]+)\\/lessons\\/([^/]+)\\/h5p\\/(.+)$/.exec(path);
      if(selected) return learner[request.method](request,{params:Promise.resolve({courseId:selected[1],lessonId:selected[2],path:selected[3].split('/')})});
      if(path.startsWith('/api/academy-studio/h5p/'))return studio[request.method](request,{params:Promise.resolve({path:path.slice('/api/academy-studio/h5p/'.length).split('/')})});
      return new Response(null,{status:404});
    }`,
    },
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
    external: ["cloudflare:workers"],
    banner: {
      js: 'import {createRequire} from "node:module"; const require=createRequire("file:///h5p.js");',
    },
    plugins: [
      fixtureLoggerPlugin,
      {
        name: "native-h5p-worker",
        setup(bundle) {
          bundle.onResolve({ filter: /^@node-rs\/crc32$/ }, () => ({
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
  const runtime = createWorker(
    {
      manifest: scriptManifest(output.outputFiles[0].text),
      compatibilityDate: "2026-05-22",
      compatibilityFlags: ["nodejs_compat"],
      env: { DB: { type: "d1", id: "DB" }, BUCKET: { type: "r2", name: "BUCKET" } },
    },
    { resourcePersistencePath: state },
  );
  t.after(() => runtime.dispose());
  const db = await runtime.getD1Database("DB");
  await db.prepare("CREATE TABLE local_h5p_acceptance_identity(id INTEGER)").run();
  const files = await readdir(join(state, "d1/miniflare-D1DatabaseObject"));
  const filename = files.find((file) => file.endsWith(".sqlite"));
  if (!filename) throw new Error("Local D1 database not found");
  const raw = new DatabaseSync(join(state, "d1/miniflare-D1DatabaseObject", filename));
  raw.exec("PRAGMA foreign_keys=ON; DROP TABLE local_h5p_acceptance_identity;");
  for (const file of (await readdir("drizzle"))
    .filter((name) => /^\d{4}_.+\.sql$/.test(name))
    .sort())
    raw.exec(await readFile(join("drizzle", file), "utf8"));
  raw.exec(`INSERT OR IGNORE INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform');
    INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES('instructor_channel','org_tngo','instructor-acceptance','Instructor','instructor','verified','active');
    INSERT INTO channel_studio_workspaces(channel_id,organization_id,status,terms_version,created_by,updated_by) VALUES('instructor_channel','org_tngo','active','channel_media_terms_v1','owner@tngo.test','owner@tngo.test');
    INSERT INTO channel_invitations(id,organization_id,channel_id,invited_email,role,token_sha256,status,expires_at,invited_by,accepted_by,accepted_at)
      VALUES('instructor_invite','org_tngo','instructor_channel','instructor@tngo.test','brand_editor','${"a".repeat(64)}','accepted','2099-01-01','owner@tngo.test','instructor@tngo.test',CURRENT_TIMESTAMP);
    INSERT INTO channel_memberships(id,organization_id,channel_id,user_email,account_user_id,role,status,invitation_id,invited_by,invited_at,activated_by,activated_at)
      VALUES('instructor_member','org_tngo','instructor_channel','instructor@tngo.test','instructor','brand_editor','active','instructor_invite','owner@tngo.test',CURRENT_TIMESTAMP,'owner@tngo.test',CURRENT_TIMESTAMP);
    INSERT INTO organization_memberships(id,organization_id,user_email,account_user_id,role,status) VALUES('h5p_owner','org_tngo','owner@tngo.test','owner','owner','active');
    INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,slug,title,status) VALUES('course','org_tngo','firearms-101','instructor','course','Course','draft');
    INSERT INTO lessons(id,course_id,title,kind,sequence) VALUES('slides','course','Slides','slides',1),('quiz','course','Quiz','quiz',2),('video','course','Video','video',3);
  `);
  raw.close();
  const bucket = await runtime.getR2Bucket("BUCKET");
  const release = JSON.parse(await readFile("lib/server/h5p/release.json", "utf8"));
  const archive = await yauzl.fromBuffer(await readFile("vendor/h5p/runtime.zip"), {
    validateFilenames: true,
    validateEntrySizes: true,
  });
  try {
    for await (const entry of archive) {
      const key = entry.filename,
        prefix = "academy/h5p/libraries/" + release.id + "/";
      if (!key.startsWith(prefix)) throw new Error("Unexpected asset archive path");
      const relative = key.slice(prefix.length).split("/");
      const descriptor =
        relative[0] === "framework"
          ? release.framework[relative[1]]?.files[relative.slice(2).join("/")]
          : release.libraries[relative[0]]?.files[relative.slice(1).join("/")];
      if (!descriptor || descriptor.size !== entry.uncompressedSize)
        throw new Error("Unexpected asset archive entry");
      const chunks = [];
      for await (const chunk of await entry.openReadStream()) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      if (createHash("sha256").update(bytes).digest("hex") !== descriptor.sha256)
        throw new Error("Asset integrity mismatch");
      await bucket.put(key, bytes);
    }
  } finally {
    await archive.close();
  }
  const fetch = async (path, options = {}, actor = "instructor") => {
    // Encode multipart once with the platform Request before crossing the
    // Node-to-workerd proxy, retaining its exact boundary header and body.
    const target = new URL(path, "https://tngo.tv");
    target.searchParams.set("fixture_actor", actor);
    const request = new Request(target, {
      ...options,
      headers: {
        origin: "https://tngo.tv",
        ...options.headers,
      },
    });
    return runtime.dispatchFetch(request.url, {
      method: request.method,
      headers: request.headers,
      ...(["GET", "HEAD"].includes(request.method) ? {} : { body: await request.arrayBuffer() }),
    });
  };
  return { runtime, db, bucket, fetch, release };
}
