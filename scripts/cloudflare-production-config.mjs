// Rewrites the Worker config produced by `npm run build` for the PRODUCTION Worker
// (tngo.tv). Used with `wrangler versions upload`, which uploads code and bindings
// only: the existing routes, custom domains and secrets of tngo.tv are left untouched.
//
// Usage: node scripts/cloudflare-production-config.mjs dist
import { readFile, readdir, writeFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";

export const PRODUCTION = Object.freeze({
  name: "tngo-tv",
  d1: {
    binding: "DB",
    database_name: "tngo-tv",
    database_id: "1a8c5a4d-d405-4d0f-a3f4-4a1d48318bb5",
  },
  r2: { binding: "BUCKET", bucket_name: "tngo-tv" },
  studioExports: { binding: "TNGO_STUDIO_EXPORTS", bucket_name: "tngo-studio" },
  // Cloudflare Email Sending (owner, 8 Dec 2026). Only the site's own sender may use it.
  email: { name: "EMAIL", allowed_sender_addresses: ["no-reply@tngo.tv"] },
  // The first encrypted chat's relay. Unused, but its migration is part of the Worker's history.
  e2eeMigration: { tag: "v1-e2ee-relay", new_sqlite_classes: ["EphemeralMessageRelay"] },
  // Encrypted Trigger OIDC PKCE state and session token store (private DO binding only).
  triggerAuthState: { name: "TRIGGER_AUTH_STATE", class_name: "TriggerAuthState" },
  triggerAuthStateMigration: {
    tag: "v2-trigger-auth-state",
    new_sqlite_classes: ["TriggerAuthState"],
  },
  // Encrypted Social chat: holds each chat's sealed messages until every device has them.
  chatLog: { name: "CHAT_LOG", class_name: "ChatLog" },
  chatLogMigration: { tag: "v3-chat-log", new_sqlite_classes: ["ChatLog"] },
  compatibility_date: "2026-09-26",
  // Owner, 25 Nov 2026: run near D1 (WEUR). Set here because each deploy replaces dashboard settings.
  placement: { mode: "smart" },
});

export function toProductionConfig(config) {
  const out = structuredClone(config);
  out.name = PRODUCTION.name;
  for (const key of ["routes", "route", "custom_domains", "env", "workers_dev", "preview_urls"])
    delete out[key];
  // tngo.tv is the only address (owner, 27 Oct 2026): `wrangler deploy` must not switch on workers.dev or preview URLs.
  out.workers_dev = false;
  out.preview_urls = false;
  out.compatibility_date = PRODUCTION.compatibility_date;
  out.placement = { ...PRODUCTION.placement };
  out.d1_databases = (out.d1_databases ?? []).map((db) => {
    if (db.binding !== "DB") return db;
    const binding = { ...db, ...PRODUCTION.d1 };
    delete binding.migrations_dir;
    return binding;
  });
  if (!out.d1_databases.some((db) => db.binding === "DB"))
    out.d1_databases.push({ ...PRODUCTION.d1 });
  out.r2_buckets = (out.r2_buckets ?? []).map((b) =>
    b.binding === "BUCKET" ? { ...b, ...PRODUCTION.r2 } : b,
  );
  if (!out.r2_buckets.some((b) => b.binding === "BUCKET"))
    out.r2_buckets.push({ ...PRODUCTION.r2 });
  if (!out.r2_buckets.some((b) => b.binding === PRODUCTION.studioExports.binding))
    out.r2_buckets.push({ ...PRODUCTION.studioExports });
  const vars = { ...(out.vars ?? {}), TNGO_E2EE_ENABLED: "true" };
  out.vars = vars;
  const doBindings = (out.durable_objects?.bindings ?? []).filter(
    (b) => b.name !== PRODUCTION.chatLog.name && b.name !== PRODUCTION.triggerAuthState.name,
  );
  out.durable_objects = {
    ...(out.durable_objects ?? {}),
    bindings: [...doBindings, { ...PRODUCTION.triggerAuthState }, { ...PRODUCTION.chatLog }],
  };
  const history = [
    PRODUCTION.e2eeMigration,
    PRODUCTION.triggerAuthStateMigration,
    PRODUCTION.chatLogMigration,
  ];
  out.migrations = [
    ...(out.migrations ?? []).filter((m) => !history.some((known) => known.tag === m.tag)),
    ...structuredClone(history),
  ];
  out.send_email = [
    ...(out.send_email ?? []).filter((b) => b.name !== PRODUCTION.email.name),
    structuredClone(PRODUCTION.email),
  ];
  // tngo.tv uses Cloudflare Images for thumbnail resizing (binding IMAGES); keep it.
  if (!out.images) out.images = { binding: "IMAGES" };
  assertProduction(out);
  return out;
}

export function assertProduction(config) {
  if (config.name !== PRODUCTION.name)
    throw new Error("Production Worker must be named " + PRODUCTION.name);
  if (!config.main) throw new Error("Worker entry point missing");
  if (config.placement?.mode !== "smart")
    throw new Error("Production Worker must use Smart Placement");
  if (config.images?.binding !== "IMAGES") throw new Error("IMAGES binding missing");
  const email = (config.send_email ?? []).find((b) => b.name === PRODUCTION.email.name);
  if (
    !email ||
    JSON.stringify(email.allowed_sender_addresses) !==
      JSON.stringify(PRODUCTION.email.allowed_sender_addresses)
  )
    throw new Error("EMAIL binding must allow only the TNGO sender");
  const chatLog = (config.durable_objects?.bindings ?? []).find(
    (b) => b.name === PRODUCTION.chatLog.name,
  );
  if (!chatLog || chatLog.class_name !== PRODUCTION.chatLog.class_name)
    throw new Error("CHAT_LOG Durable Object binding missing");
  const authState = (config.durable_objects?.bindings ?? []).find(
    (b) => b.name === PRODUCTION.triggerAuthState.name,
  );
  if (!authState || authState.class_name !== PRODUCTION.triggerAuthState.class_name)
    throw new Error("TRIGGER_AUTH_STATE Durable Object binding missing");
  if (config.vars?.TNGO_E2EE_ENABLED !== "true")
    throw new Error("TNGO_E2EE_ENABLED must be enabled");
  if (config.routes || config.route || config.custom_domains)
    throw new Error("Refusing: routes are managed on tngo.tv, not by this upload");
  const db = (config.d1_databases ?? []).find((d) => d.binding === "DB");
  if (db?.database_id !== PRODUCTION.d1.database_id)
    throw new Error("DB must be the production database");
  if (!isDeepStrictEqual(config.r2_buckets, [PRODUCTION.r2, PRODUCTION.studioExports]))
    throw new Error("R2 must contain only the production archive and Studio exports");
}

async function findConfigs(dir) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await findConfigs(path)));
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
  if (configs.length !== 1)
    throw new Error(`Expected exactly one Worker config, found ${configs.length}`);
  console.log(configs[0]);
}
