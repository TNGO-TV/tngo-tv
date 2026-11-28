import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import {
  writeFile,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
const exec = promisify(execFile);

// Build a separate local Worker so the release flag and shared build outputs are untouched.
export async function startVisitorWorker(t, enforced = true) {
  const root = await mkdtemp(join(tmpdir(), "public-visitor-"));
  let proc;
  t.after(async () => {
    if (proc && proc.exitCode === null && proc.signalCode === null) {
      const stopped = once(proc, "exit");
      proc.kill("SIGTERM");
      const timer = setTimeout(() => proc.kill("SIGKILL"), 8000);
      try {
        await stopped;
      } finally {
        clearTimeout(timer);
      }
    }
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  });
  const production = [
    "app",
    "lib",
    "db",
    "data",
    "vendor",
    "public",
    "build",
    "worker",
    "drizzle",
    "scripts",
    "docs/figma",
    ".openai/hosting.json",
    "package.json",
    "vite.config.ts",
    "tsconfig.json",
    "next.config.ts",
    "proxy.ts",
    "postcss.config.mjs",
  ];
  const { stdout } = await exec(
    "git",
    ["ls-files", "-co", "--exclude-standard", "-z", "--", ...production],
    { maxBuffer: 4 * 1024 * 1024 },
  );
  for (const file of stdout.split("\0").filter(Boolean)) {
    const dest = join(root, file);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(file, dest);
  }
  // Exercise the same FilmPlayer used by homepage slots, without publishing a film or minting a token.
  const filmProbe = join(root, "app/visitor-playback-fixture");
  await mkdir(filmProbe);
  await writeFile(
    join(filmProbe, "page.tsx"),
    `import {FilmPlayer} from "../watch/film-player"; export default function FilmProbe(){return <FilmPlayer title="Film" endpoint="/api/v1/homepage/slots/hero/playback"/>}`,
  );
  await symlink(resolve("node_modules"), join(root, "node_modules"), "dir");
  const options = {
    cwd: root,
    env: {
      ...process.env,
      WRANGLER_SEND_METRICS: "false",
      WRANGLER_LOG_PATH: join(root, "wrangler.log"),
    },
    maxBuffer: 16 * 1024 * 1024,
    timeout: 180000,
  };
  const build = `import {createBuilder} from "vite";
 const builder=await createBuilder({plugins:[{name:"visitor-fixture",enforce:"pre",transform(source,id){
 if(id.endsWith("/lib/domain/access.ts")) return source.replace(/export const PAYWALL_ENFORCED = (?:false|true);/,"export const PAYWALL_ENFORCED = ${enforced};");
 }}]});await builder.buildApp();`;
  await exec(process.execPath, ["--input-type=module", "-e", build], options);
  const config = join(root, "dist/server/wrangler.json");
  const settings = JSON.parse(await readFile(config, "utf8"));
  const id = settings.d1_databases[0].database_id;
  assert.equal(id, "00000000-0000-4000-8000-000000000000");
  assert.deepEqual(settings.vars, {});
  const state = join(root, "state"),
    d1 = join(state, "v3/d1");
  await mkdir(d1, { recursive: true });
  await exec(
    process.execPath,
    ["scripts/figma-local-d1.mjs", d1, id, settings.compatibility_date],
    options,
  );
  const folder = join(d1, "miniflare-D1DatabaseObject");
  const dbfile = (await readdir(folder)).find(
    (f) => f.endsWith(".sqlite") && f !== "metadata.sqlite",
  );
  const db = new DatabaseSync(join(folder, dbfile));
  try {
    db.exec("DROP TABLE figma_check_local_identity;PRAGMA foreign_keys=ON");
    for (const file of (await readdir("drizzle")).filter((f) => /^\d.*\.sql$/.test(f)).sort()) {
      db.exec(await readFile(join("drizzle", file), "utf8"));
      if (file.startsWith("0000_"))
        db.prepare("INSERT INTO organizations(id,slug,name,kind) VALUES(?,?,?,?)").run(
          "org_tngo",
          "tngo",
          "TNGO",
          "platform",
        );
    }
    const map = JSON.parse(await readFile("docs/figma/page-map.json", "utf8")).pages;
    for (const route of ["/news/[slug]", "/calendar/[id]"])
      db.exec(await readFile(map[route].fixture, "utf8"));
  } finally {
    db.close();
  }
  proc = spawn(
    process.execPath,
    [
      "node_modules/wrangler/bin/wrangler.js",
      "dev",
      "--local",
      "--config",
      config,
      "--persist-to",
      state,
      "--ip",
      "127.0.0.1",
      "--port",
      "0",
      "--inspector-port",
      "0",
    ],
    { cwd: root, env: options.env, stdio: ["ignore", "pipe", "pipe"] },
  );
  let output = "";
  const add = (data) => {
    output = (output + data).slice(-4000);
  };
  proc.stdout.on("data", add);
  proc.stderr.on("data", add);
  for (let i = 0; i < 160; i++) {
    const origin = /Ready on (http:\/\/127\.0\.0\.1:\d+)/.exec(output)?.[1];
    if (origin) return origin;
    assert.equal(proc.exitCode, null, "Local visitor Worker stopped");
    await delay(250);
  }
  throw Error("Local visitor Worker did not start");
}
