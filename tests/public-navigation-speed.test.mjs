import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { measurePublicSpeed, speedRoutes } from "../scripts/acceptance/public-speed.mjs";

test(
  "first and repeat mobile navigations paint the published public routes",
  { timeout: 240000 },
  async () => {
    const config = "dist/server/wrangler.json";
    const settings = JSON.parse(await readFile(config, "utf8"));
    assert.equal(settings.d1_databases[0].database_id, "00000000-0000-4000-8000-000000000000");
    assert.deepEqual(settings.vars, {});
    const state = await mkdtemp(join(tmpdir(), "public-speed-"));
    const args = ["node_modules/wrangler/bin/wrangler.js"];
    const local = ["--local", "--config", config, "--persist-to", state];
    const options = {
      env: {
        ...process.env,
        WRANGLER_SEND_METRICS: "false",
        WRANGLER_REGISTRY_PATH: join(state, "registry"),
        WRANGLER_LOG_PATH: join(state, "wrangler.log"),
      },
    };
    let server;
    try {
      const seed = spawn(
        process.execPath,
        [
          ...args,
          "d1",
          "execute",
          "DB",
          ...local,
          "--command",
          "CREATE TABLE speed_probe(id INTEGER)",
        ],
        { ...options, stdio: "ignore" },
      );
      assert.equal((await once(seed, "exit"))[0], 0);
      const directory = join(state, "v3/d1/miniflare-D1DatabaseObject");
      const files = (await readdir(directory)).filter(
        (name) => name.endsWith(".sqlite") && name !== "metadata.sqlite",
      );
      assert.equal(files.length, 1);
      const db = new DatabaseSync(join(directory, files[0]));
      try {
        db.exec("DROP TABLE speed_probe; PRAGMA foreign_keys=ON");
        for (const file of (await readdir("drizzle"))
          .filter((name) => /^\d.*\.sql$/.test(name))
          .sort()) {
          db.exec(await readFile(join("drizzle", file), "utf8"));
          if (file.startsWith("0000_"))
            db.prepare(
              "INSERT INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')",
            ).run();
        }
      } finally {
        db.close();
      }
      server = spawn(
        process.execPath,
        [...args, "dev", ...local, "--ip", "127.0.0.1", "--port", "0", "--inspector-port", "0"],
        { ...options, stdio: ["ignore", "pipe", "pipe"] },
      );
      let output = "";
      server.stdout.on("data", (data) => {
        output = (output + data).slice(-16000);
      });
      server.stderr.on("data", (data) => {
        output = (output + data).slice(-16000);
      });
      let origin;
      for (let attempt = 0; attempt < 120 && !origin; attempt++) {
        assert.equal(server.exitCode, null, output);
        origin = /Ready on (http:\/\/127\.0\.0\.1:\d+)/.exec(output)?.[1];
        if (!origin) await delay(250);
      }
      assert.ok(origin, output);
      const rows = await measurePublicSpeed(origin);
      for (const [index, path] of speedRoutes.entries()) {
        const visits = rows.filter((row) => row.path === path);
        assert.equal(visits.length, 2);
        for (const row of visits) {
          // The isolated release migrations have brand channels, but no released article or film.
          if (index >= 4 && row.status === 404) {
            assert.equal(row.metrics, null);
            continue;
          }
          assert.equal(row.status, 200, path);
          assert.ok(row.metrics?.ttfb > 0 && row.metrics?.lcp > 0, path);
        }
      }
    } finally {
      if (server && server.exitCode === null) {
        const stopped = once(server, "exit");
        server.kill("SIGTERM");
        const timer = setTimeout(() => server.kill("SIGKILL"), 10000);
        try {
          await stopped;
        } finally {
          clearTimeout(timer);
        }
      }
      await rm(state, { recursive: true, force: true });
    }
  },
);

// The speed PR measures production from Actions as well as the isolated Worker.
// Re-running this job after deployment keeps the runner and routes comparable.
const speedReview =
  process.env.GITHUB_EVENT_NAME === "pull_request" && process.env.GITHUB_HEAD_REF === "codex/speed";
const speedDispatch =
  process.env.GITHUB_EVENT_NAME === "workflow_dispatch" &&
  process.env.GITHUB_REF === "refs/heads/codex/speed";
if (speedReview || speedDispatch) {
  test("measure published pages from the hosted runner", { timeout: 240000 }, async () => {
    const rows = await measurePublicSpeed("https://tngo.tv");
    assert.equal(rows.length, speedRoutes.length * 2);
    for (const row of rows) {
      assert.equal(row.status, 200, row.path);
      assert.ok(row.metrics?.ttfb > 0 && row.metrics?.lcp > 0, row.path);
    }
  });
}
