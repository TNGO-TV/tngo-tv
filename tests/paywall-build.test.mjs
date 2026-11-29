import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { constants } from "node:fs";
import {
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  stat,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Parser } from "htmlparser2";
import { loadEnv } from "vite";
import { publicWorker } from "./helpers/public-worker.mjs";

const exec = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const base = "f2d5aa3263ffe2e5f5d8b27bfbeb03dff1a7fb83";

async function buildBase(dir) {
  const archive = join(dir, "source.tar");
  await exec("git", ["archive", "--output", archive, base], { cwd: root });
  await exec("tar", ["-xf", archive, "-C", dir]);
  await rm(archive);

  // The RSC manifest depends on whether dependencies resolve inside the project.
  // Mirror the install topology, keeping generated caches private to each build.
  const modules = join(root, "node_modules");
  const target = join(dir, "node_modules");
  if ((await lstat(modules)).isSymbolicLink()) {
    await symlink(await realpath(modules), target, "dir");
  } else {
    await cp(modules, target, {
      recursive: true,
      verbatimSymlinks: true,
      mode: constants.COPYFILE_FICLONE,
      filter: (path) =>
        ![".vite", ".vite-temp", ".cache", ".mf"].some((name) => path === join(modules, name)),
    });
  }
  await exec(process.execPath, ["node_modules/vinext/dist/cli.js", "build"], {
    cwd: dir,
    maxBuffer: 16 * 1024 * 1024,
    env: {
      ...process.env,
      ...loadEnv("production", root, "NEXT_PUBLIC_"),
      WRANGLER_SEND_METRICS: "false",
    },
  });
}

const family = (href) => href.replace(/-[\w-]{8}\.js$/, ".js");

async function clientOutput(t, project) {
  const client = join(project, "dist/client");
  const manifest = JSON.parse(await readFile(join(client, ".vite/manifest.json"), "utf8"));
  const chunks = Object.values(manifest);
  const files = await readdir(join(client, "assets"));
  assert.ok(!files.some((file) => family(file) === "access.js"), "standalone access chunk");
  const navigation = chunks.find((chunk) => chunk.name === "visitor-navigation");
  const code = await readFile(join(client, navigation.file), "utf8");
  for (const route of ["/watch/short-form", "/account/billing", "/sign-up"])
    assert.ok(code.includes(route), "navigation route map missing " + route);

  const byURL = new Map(chunks.map((chunk) => ["/" + chunk.file, chunk]));
  const pages = {};
  for (const path of ["/", "/sign-up", "/account"]) {
    await t.test((project === root ? "candidate " : "base ") + path, async (routeTest) => {
      const runtime = await publicWorker(
        routeTest,
        {
          TNGO_CLERK_ENABLED: "true",
          CLERK_PUBLISHABLE_KEY: "pk_test_" + Buffer.from("clerk.tngo.tv$").toString("base64"),
          CLERK_SECRET_KEY: "sk_test_fixture",
        },
        project,
      );
      const response = await runtime.dispatchFetch("https://tngo.tv" + path, {
        headers: { accept: "text/html" },
        redirect: "manual",
      });
      assert.equal(response.status, 200, path);
      assert.match(response.headers.get("content-type"), /text\/html/, path);
      const preloads = [],
        scripts = new Set();
      let inScript = false;
      new Parser({
        onopentag(name, attrs) {
          if (name === "link" && attrs.rel?.split(/\s+/).includes("modulepreload"))
            preloads.push(attrs.href);
          if (name === "script") {
            inScript = true;
            if (attrs.src?.startsWith("/assets/")) scripts.add(attrs.src);
          }
        },
        ontext(value) {
          if (inScript)
            for (const match of value.matchAll(/import\(\s*["'](\/assets\/[^"']+\.js)["']\s*\)/g))
              scripts.add(match[1]);
        },
        onclosetag(name) {
          if (name === "script") inScript = false;
        },
      }).end(await response.text());
      assert.ok(preloads.length && scripts.size, "expected modulepreloads and a browser entry");
      const sizes = {};
      const seen = new Set();
      async function visit(chunk) {
        assert.ok(chunk, "referenced client chunk missing from manifest");
        if (seen.has(chunk.file)) return;
        seen.add(chunk.file);
        (sizes[family(chunk.file)] ??= []).push((await stat(join(client, chunk.file))).size);
        for (const key of chunk.imports ?? []) await visit(manifest[key]);
      }
      for (const href of [...preloads, ...scripts]) await visit(byURL.get(href));
      for (const values of Object.values(sizes)) values.sort((a, b) => a - b);
      pages[path] = { preloads: preloads.map(family), sizes };
    });
  }
  return pages;
}

test(
  "flag-off pages preserve preload families, navigation and referenced chunk sizes",
  { timeout: 480000 },
  async (t) => {
    const tmp = resolve(root, ".sites-runtime/tmp");
    await mkdir(tmp, { recursive: true });
    const reference = await mkdtemp(join(tmp, "paywall-base-"));
    t.after(() => rm(reference, { recursive: true, force: true, maxRetries: 3 }));
    await buildBase(reference);
    const before = await clientOutput(t, reference);
    const after = await clientOutput(t, root);
    for (const path of Object.keys(before)) {
      assert.deepEqual(after[path].preloads, before[path].preloads, path + " modulepreloads");
      const previous = before[path].sizes;
      const current = after[path].sizes;
      assert.deepEqual(
        Object.keys(current).sort(),
        Object.keys(previous).sort(),
        path + " referenced chunks",
      );
      for (const name of Object.keys(previous)) {
        assert.equal(current[name].length, previous[name].length, name);
        for (const [i, bytes] of previous[name].entries()) {
          const delta = current[name][i] - bytes;
          assert.ok(Math.abs(delta) <= 100, path + " " + name + " changed by " + delta + " bytes");
        }
      }
    }
  },
);
