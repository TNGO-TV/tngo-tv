import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { createWorker, textBindings, Log, LogLevel } from "../support/miniflare.mjs";

// Mount the production bundle with its static assets and a disposable migrated D1.
export async function publicWorker(
  t,
  bindings = {},
  project = process.cwd(),
  outbound = () => new Response(null, { status: 503 }),
  isolatedBindings = {},
) {
  const state = await mkdtemp(join(tmpdir(), "tngo-public-worker-"));
  const dir = resolve(project, "dist/server");
  const config = JSON.parse(await readFile(join(dir, "wrangler.json"), "utf8"));
  const files = await readdir(dir, { recursive: true });
  const modules = Object.fromEntries(
    await Promise.all(
      [config.main, ...files.filter((file) => file !== config.main && file.endsWith(".js"))].map(
        async (file) => [file, { type: "esm", contents: await readFile(join(dir, file), "utf8") }],
      ),
    ),
  );
  const runtime = createWorker(
    {
      manifest: { mainModule: config.main, modulesRoot: dir, modules },
      compatibilityDate: config.compatibility_date,
      compatibilityFlags: config.compatibility_flags,
      ...(isolatedBindings.exports ? { exports: isolatedBindings.exports } : {}),
      env: {
        ...textBindings(bindings),
        DB: { type: "d1", id: "DB" },
        BUCKET: { type: "r2", name: "BUCKET" },
        ASSETS: { type: "assets" },
        ...isolatedBindings.env,
      },
      assets: { directory: resolve(project, "dist/client"), hasUserWorker: true },
    },
    {
      cf: false,
      ...(isolatedBindings.https
        ? {
            https: true,
            httpsCert: isolatedBindings.httpsCert,
            httpsKey: isolatedBindings.httpsKey,
            host: "127.0.0.1",
            port: 0,
          }
        : {}),
      resourcePersistencePath: state,
      ...(isolatedBindings.resourceTmpPath
        ? { resourceTmpPath: isolatedBindings.resourceTmpPath, log: new Log(LogLevel.ERROR) }
        : {}),
      dev: {
        outboundService: { type: "fetcher", handler: outbound },
      },
    },
  );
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
    for (const migration of (await readdir(join(project, "drizzle")))
      .filter((f) => /^\d.*\.sql$/.test(f))
      .sort()) {
      db.exec(await readFile(join(project, "drizzle", migration), "utf8"));
      if (migration.startsWith("0000_"))
        db.exec(
          "INSERT INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')",
        );
    }
    if (isolatedBindings.seedDatabase) await isolatedBindings.seedDatabase(db);
  } finally {
    db.close();
  }
  return runtime;
}
