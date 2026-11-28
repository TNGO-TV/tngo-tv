import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { Miniflare } from "miniflare";

// Mount the production bundle with its static assets and a disposable migrated D1.
export async function publicWorker(t) {
  const state = await mkdtemp(join(tmpdir(), "tngo-public-worker-"));
  const dir = resolve("dist/server");
  const config = JSON.parse(await readFile(join(dir, "wrangler.json"), "utf8"));
  const files = await readdir(dir, { recursive: true });
  const modules = await Promise.all(
    [config.main, ...files.filter((f) => f !== config.main && f.endsWith(".js"))].map(
      async (file) => ({
        type: "ESModule",
        path: join(dir, file),
        contents: await readFile(join(dir, file), "utf8"),
      }),
    ),
  );
  const runtime = new Miniflare({
    modulesRoot: dir,
    modules,
    compatibilityDate: config.compatibility_date,
    compatibilityFlags: config.compatibility_flags,
    cf: false,
    d1Databases: ["DB"],
    d1Persist: state,
    r2Buckets: ["BUCKET"],
    outboundService: () => new Response(null, { status: 503 }),
    assets: {
      directory: resolve("dist/client"),
      binding: "ASSETS",
      routerConfig: { has_user_worker: true },
      assetConfig: { compatibility_date: config.compatibility_date },
    },
  });
  t.after(async () => {
    try {
      await runtime.dispose();
    } finally {
      await rm(state, { recursive: true, force: true });
    }
  });
  await (await runtime.getD1Database("DB")).prepare("SELECT 1").first();
  const file = (await readdir(state, { recursive: true })).find(
    (name) => name.endsWith(".sqlite") && !name.endsWith("metadata.sqlite"),
  );
  const db = new DatabaseSync(join(state, file));
  try {
    for (const migration of (await readdir("drizzle"))
      .filter((f) => /^\d.*\.sql$/.test(f))
      .sort()) {
      db.exec(await readFile(join("drizzle", migration), "utf8"));
      if (migration.startsWith("0000_"))
        db.exec(
          "INSERT INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')",
        );
    }
  } finally {
    db.close();
  }
  return runtime;
}
