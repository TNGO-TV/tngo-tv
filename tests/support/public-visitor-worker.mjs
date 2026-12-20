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
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { brandChannelFixture } from "../helpers/brand-channel-fixture.mjs";
const channel = brandChannelFixture("visitor-test");
const exec = promisify(execFile);
const repository = fileURLToPath(new URL("../../", import.meta.url));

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
  const { stdout } = await exec("git", ["ls-files", "-z"], {
    cwd: repository,
    maxBuffer: 4 * 1024 * 1024,
  });
  for (const file of stdout.split("\0").filter(Boolean)) {
    const dest = join(root, file);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(join(repository, file), dest);
  }
  // Exercise the same FilmPlayer used by homepage slots, without publishing a film or minting a token.
  const filmProbe = join(root, "app/news/visitor-playback-fixture");
  await mkdir(filmProbe);
  await writeFile(
    join(filmProbe, "page.tsx"),
    `import {FilmPlayer} from "../../watch/film-player"; export default function FilmProbe(){return <FilmPlayer title="Film" endpoint="/api/v1/homepage/slots/hero/playback"/>}`,
  );
  await symlink(join(repository, "node_modules"), join(root, "node_modules"), "dir");
  const options = {
    cwd: root,
    env: {
      ...process.env,
      WRANGLER_SEND_METRICS: "false",
      WRANGLER_REGISTRY_PATH: join(root, "registry"),
      WRANGLER_LOG_PATH: join(root, "wrangler.log"),
    },
    maxBuffer: 16 * 1024 * 1024,
    timeout: 180000,
  };
  // Only this disposable build has a catalogue entry. Its database must also verify the channel.
  const catalogue = join(root, "lib/domain/manufacturer-channels.ts");
  const source = await readFile(catalogue, "utf8");
  const empty = "readonly LaunchManufacturerChannel[] = []";
  assert.ok(source.includes(empty));
  await writeFile(
    catalogue,
    source.replace(empty, "readonly LaunchManufacturerChannel[] = " + JSON.stringify([channel])),
  );
  const build = `import {createBuilder} from "vite";
 const builder=await createBuilder({plugins:[{name:"visitor-fixture",enforce:"pre",transform(source,id){
 if(id.endsWith("/lib/domain/paywall/index.ts")) return source.replace(/export const PAYWALL_ENFORCED = (?:false|true);/,"export const PAYWALL_ENFORCED = ${enforced};");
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
  await exec(process.execPath, ["scripts/local-d1.mjs", d1, id, settings.compatibility_date], {
    ...options,
    cwd: repository,
  });
  const folder = join(d1, "miniflare-D1DatabaseObject");
  const dbfile = (await readdir(folder)).find(
    (f) => f.endsWith(".sqlite") && f !== "metadata.sqlite",
  );
  const db = new DatabaseSync(join(folder, dbfile));
  try {
    db.exec("DROP TABLE fixture_check_local_identity;PRAGMA foreign_keys=ON");
    for (const file of (await readdir(join(repository, "drizzle")))
      .filter((f) => /^\d.*\.sql$/.test(f))
      .sort()) {
      db.exec(await readFile(join(repository, "drizzle", file), "utf8"));
      if (file.startsWith("0000_"))
        db.prepare("INSERT INTO organizations(id,slug,name,kind) VALUES(?,?,?,?)").run(
          "org_tngo",
          "tngo",
          "TNGO",
          "platform",
        );
    }
    db.prepare(
      "INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES(?,'org_tngo',?,?,'manufacturer','verified','active')",
    ).run(channel.id, channel.slug, channel.name);
    db.prepare(
      "INSERT INTO channel_relationship_disclosures(id,organization_id,channel_id,disclosure_kind,disclosure_text,recorded_by,effective_from) VALUES('visitor-disclosure','org_tngo',?,'official_channel_authorship',?,'fixture',CURRENT_TIMESTAMP)",
    ).run(channel.id, channel.officialChannelDisclosure);
    const map = JSON.parse(
      await readFile(join(repository, "tests/fixtures/pages/routes.json"), "utf8"),
    ).pages;
    for (const route of ["/news/[slug]", "/calendar/[id]"])
      db.exec(await readFile(join(repository, map[route].fixture), "utf8"));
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
