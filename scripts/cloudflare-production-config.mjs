// Rewrites the Worker config produced by `npm run build` for the PRODUCTION Worker
// (tngo.tv). Used with `wrangler versions upload`, which uploads code and bindings
// only: the existing routes, custom domains and secrets of tngo.tv are left untouched.
// Refuses any test-site value, so production can never run in test mode.
//
// Usage: node scripts/cloudflare-production-config.mjs dist
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const PRODUCTION = Object.freeze({
  name: "tngo-tv",
  d1: { binding: "DB", database_name: "tngo-tv", database_id: "1a8c5a4d-d405-4d0f-a3f4-4a1d48318bb5" },
  r2: { binding: "BUCKET", bucket_name: "tngo-tv" },
  compatibility_date: "2026-09-26",
});
const TEST_VALUES = ["tngo-tv-test", "a0993dfe-58e8-4121-b29c-7c368e64c58c", "tngotv.com"];

export function toProductionConfig(config) {
  const out = structuredClone(config);
  out.name = PRODUCTION.name;
  for (const key of ["routes", "route", "custom_domains", "env", "workers_dev", "preview_urls"]) delete out[key];
  out.compatibility_date = PRODUCTION.compatibility_date;
  out.d1_databases = (out.d1_databases ?? []).map(db => { if (db.binding !== "DB") return db; const { migrations_dir: _m, ...rest } = db; return { ...rest, ...PRODUCTION.d1 }; });
  if (!out.d1_databases.some(db => db.binding === "DB")) out.d1_databases.push({ ...PRODUCTION.d1 });
  out.r2_buckets = (out.r2_buckets ?? []).map(b => b.binding === "BUCKET" ? { ...b, ...PRODUCTION.r2 } : b);
  if (!out.r2_buckets.some(b => b.binding === "BUCKET")) out.r2_buckets.push({ ...PRODUCTION.r2 });
  const { TNGO_ENVIRONMENT: _e, TNGO_SHOP_ODOO_PRICELIST_ID: _p, TNGO_SHOP_ODOO_CARRIER_ID: _c, TNGO_SHOP_ODOO_JOURNAL_ID: _j, ...vars } = out.vars ?? {};
  out.vars = vars;
  // tngo.tv uses Cloudflare Images for thumbnail resizing (binding IMAGES); keep it.
  if (!out.images) out.images = { binding: "IMAGES" };
  assertProduction(out);
  return out;
}

export function assertProduction(config) {
  const text = JSON.stringify(config);
  if (config.name !== PRODUCTION.name) throw new Error("Production Worker must be named " + PRODUCTION.name);
  if (!config.main) throw new Error("Worker entry point missing");
  if (config.images?.binding !== "IMAGES") throw new Error("IMAGES binding missing");
  for (const value of TEST_VALUES) if (text.includes(value)) throw new Error("Refusing: test-site value present: " + value);
  if (config.vars?.TNGO_ENVIRONMENT) throw new Error("Refusing: production must not set TNGO_ENVIRONMENT");
  if (config.routes || config.route || config.custom_domains) throw new Error("Refusing: routes are managed on tngo.tv, not by this upload");
  const db = (config.d1_databases ?? []).find(d => d.binding === "DB");
  if (db?.database_id !== PRODUCTION.d1.database_id) throw new Error("DB must be the production database");
  if ((config.r2_buckets ?? []).find(b => b.binding === "BUCKET")?.bucket_name !== PRODUCTION.r2.bucket_name) throw new Error("BUCKET must be the production bucket");
}

async function findConfigs(dir) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...await findConfigs(path));
    else if (entry.name === "wrangler.json") found.push(path);
  }
  return found;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const configs = [];
  for (const path of await findConfigs(process.argv[2] ?? "dist")) {
    const config = JSON.parse(await readFile(path, "utf8"));
    if (!config.main) continue;
    await writeFile(path, JSON.stringify(toProductionConfig(config), null, 2) + "\n");
    configs.push(path);
  }
  if (configs.length !== 1) throw new Error(`Expected exactly one Worker config, found ${configs.length}`);
  console.log(configs[0]);
}
