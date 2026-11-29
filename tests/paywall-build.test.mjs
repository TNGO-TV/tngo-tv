import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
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
const base = "e0fa5edef84a0abf3f2010d5b500a39c49a78b0f";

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

async function clientOutput(t, project) {
  const directory = join(project, "dist/client/assets");
  const files = (await readdir(directory, { recursive: true }))
    .filter((file) => /\.(?:js|css)$/.test(file))
    .sort();
  assert.ok(files.some((file) => file.endsWith(".js")));
  const assets = Object.fromEntries(
    await Promise.all(
      files.map(async (file) => [
        file,
        createHash("sha256")
          .update(await readFile(join(directory, file)))
          .digest("hex"),
      ]),
    ),
  );
  const modulepreloads = {};
  for (const path of ["/", "/sign-up", "/account"]) {
    // React can discover the same modules in a different order on a warm isolate.
    // Give every route its own first request and compare both orders with the base.
    await t.test(project === root ? "candidate " + path : "base " + path, async (routeTest) => {
      const runtime = await publicWorker(
        routeTest,
        {
          TNGO_CLERK_ENABLED: "true",
          CLERK_PUBLISHABLE_KEY: "pk_test_" + Buffer.from("clerk.tngo.tv$").toString("base64"),
          CLERK_SECRET_KEY: "sk_test_fixture",
        },
        project,
      );
      modulepreloads[path] = {
        cold: await pagePreloads(runtime, path, assets),
        warm: await pagePreloads(runtime, path, assets),
      };
    });
  }
  return { assets, modulepreloads };
}

async function pagePreloads(runtime, path, assets) {
  const response = await runtime.dispatchFetch("https://tngo.tv" + path, {
    headers: { accept: "text/html" },
    redirect: "manual",
  });
  assert.equal(response.status, 200, path);
  assert.match(response.headers.get("content-type"), /text\/html/, path);
  const hrefs = [];
  new Parser({
    onopentag(name, attrs) {
      if (name === "link" && attrs.rel?.split(/\s+/).includes("modulepreload"))
        hrefs.push(attrs.href);
    },
  }).end(await response.text());
  assert.ok(hrefs.length, path);
  for (const href of hrefs)
    assert.ok(
      href.startsWith("/assets/") && Object.hasOwn(assets, href.slice("/assets/".length)),
      href,
    );
  return hrefs;
}

test(
  "flag-off production assets and page modulepreloads match the integration base",
  { timeout: 480000 },
  async (t) => {
    const tmp = resolve(root, ".sites-runtime/tmp");
    await mkdir(tmp, { recursive: true });
    const reference = await mkdtemp(join(tmp, "paywall-base-"));
    try {
      await buildBase(reference);
      assert.deepEqual(await clientOutput(t, root), await clientOutput(t, reference), base);
    } finally {
      t.after(() => rm(reference, { recursive: true, force: true, maxRetries: 3 }));
    }
  },
);
