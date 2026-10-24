// Rewrites the Worker config produced by `npm run build` so it deploys ONLY to
// the isolated TNGO test environment on Cloudflare. It refuses to produce a
// config that could reach production (name, database, bucket, routes, domains).
//
// Usage: node scripts/cloudflare-test-config.mjs dist [--preserve-settings]
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const TEST = Object.freeze({
  name: "tngo-tv-test",
  d1: { binding: "DB", database_name: "tngo-tv-test", database_id: "a0993dfe-58e8-4121-b29c-7c368e64c58c" },
  r2: { binding: "BUCKET", bucket_name: "tngo-tv-test" },
  // Odoo test copy records the shop uses: USD price list, delivery method, bank journal.
  // Owner decision (9 Oct 2026): tngotv.com is the test site. tngo.tv stays production-only.
  domains: ["tngotv.com"],
  shop: { TNGO_SHOP_ODOO_PRICELIST_ID: "7", TNGO_SHOP_ODOO_CARRIER_ID: "1", TNGO_SHOP_ODOO_JOURNAL_ID: "14" },
});
const PRODUCTION = Object.freeze({ name: "tngo-tv", d1: "1a8c5a4d-d405-4d0f-a3f4-4a1d48318bb5", r2: "tngo-tv" });

export function toTestConfig(config, { preserveSettings = false } = {}) {
  const out = structuredClone(config);
  out.name = TEST.name;
  out.workers_dev = true;
  out.preview_urls = false;
  for (const key of ["routes", "route", "custom_domains", "env"]) delete out[key];
  out.routes = TEST.domains.map(pattern => ({ pattern, custom_domain: true }));
  out.d1_databases = (out.d1_databases ?? []).map(db => { if (db.binding !== "DB") return db; const { migrations_dir: _ignored, ...rest } = db; return { ...rest, ...TEST.d1 }; });
  if (!out.d1_databases.some(db => db.binding === "DB")) out.d1_databases.push({ ...TEST.d1 });
  out.r2_buckets = (out.r2_buckets ?? []).map(b => b.binding === "BUCKET" ? { ...b, ...TEST.r2 } : b);
  if (!out.r2_buckets.some(b => b.binding === "BUCKET")) out.r2_buckets.push({ ...TEST.r2 });
  if (preserveSettings) {
    // An ordinary code deployment must not replace existing application settings.
    // No local vars are submitted; Wrangler retains remote vars and secrets.
    out.vars = {};
    out.keep_vars = true;
    // Local Images emulation is not authority to provision a hosted binding.
    // The bootstrap restores IMAGES only when existing remote metadata has it.
    delete out.images;
  } else {
    out.vars = { ...(out.vars ?? {}), TNGO_ENVIRONMENT: "test", ...TEST.shop };
  }
  assertIsolated(out);
  return out;
}

export function assertIsolated(config) {
  const text = JSON.stringify(config);
  if (config.name !== TEST.name) throw new Error("Test Worker must be named " + TEST.name);
  if (text.includes(PRODUCTION.d1)) throw new Error("Refusing: production D1 database id present");
  if ((config.r2_buckets ?? []).some(b => b.bucket_name === PRODUCTION.r2)) throw new Error("Refusing: production R2 bucket present");
  if ((config.d1_databases ?? []).some(db => db.database_name === PRODUCTION.name)) throw new Error("Refusing: production D1 name present");
  const hosts = [...(config.routes ?? []), ...(config.route ? [config.route] : []), ...(config.custom_domains ?? [])].map(r => typeof r === "string" ? r : r.pattern ?? r.hostname ?? "");
  if (hosts.some(h => /(^|\.)tngo\.tv(\/|$)/i.test(h) || !TEST.domains.includes(h))) throw new Error("Refusing: production hostname present");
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
  const dist = process.argv[2] ?? "dist";
  const configs = [];
  for (const path of await findConfigs(dist)) {
    const config = JSON.parse(await readFile(path, "utf8"));
    if (!config.main) continue;
    await writeFile(path, JSON.stringify(toTestConfig(config, { preserveSettings: process.argv.includes("--preserve-settings") }), null, 2) + "\n");
    configs.push(path);
  }
  if (configs.length !== 1) throw new Error(`Expected exactly one Worker config in ${dist}, found ${configs.length}: ${configs.join(", ")}`);
  console.log(configs[0]);
}
