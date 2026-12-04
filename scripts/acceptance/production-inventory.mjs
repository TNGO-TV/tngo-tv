// READ-ONLY inventory of the production Worker (tngo.tv) before a release: bindings,
// variables, secret NAMES (never values), schedules, routes, current deployment,
// applied database migrations and a Time Travel bookmark of the production database.
// Every request here is a GET or a SELECT. Env: CLOUDFLARE_API_TOKEN
const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
const PROD = { name: "tngo-tv", d1: "1a8c5a4d-d405-4d0f-a3f4-4a1d48318bb5" };
async function cf(path, init = {}) {
  if ((init.method ?? "GET") !== "GET" && !path.endsWith("/query")) throw new Error("read-only");
  const r = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
  });
  const b = await r.json().catch(() => ({}));
  if (!r.ok || b.success === false)
    return { error: `${r.status} ${JSON.stringify(b.errors ?? b).slice(0, 160)}` };
  return b.result;
}
const select = (sql) => {
  if (!/^\s*SELECT\b/i.test(sql)) throw new Error("read-only");
  return cf(`/accounts/${account}/d1/database/${PROD.d1}/query`, {
    method: "POST",
    body: JSON.stringify({ sql }),
  });
};
const account = (await cf("/accounts"))[0].id;
const out = {};
const settings = await cf(`/accounts/${account}/workers/scripts/${PROD.name}/settings`);
out.compatibility = settings.error ?? {
  date: settings.compatibility_date,
  flags: settings.compatibility_flags,
  usageModel: settings.usage_model,
  logpush: settings.logpush,
  observability: settings.observability?.enabled,
};
out.bindings =
  settings.error ??
  (settings.bindings ?? []).map((b) => ({
    type: b.type,
    name: b.name,
    ...(b.type === "plain_text" ? { value: String(b.text).slice(0, 60) } : {}),
    ...(b.database_id ? { db: b.database_id } : {}),
    ...(b.bucket_name ? { bucket: b.bucket_name } : {}),
    ...(b.class_name ? { class: b.class_name } : {}),
    ...(b.namespace_id ? { ns: b.namespace_id } : {}),
  }));
out.schedules = await cf(`/accounts/${account}/workers/scripts/${PROD.name}/schedules`);
const deployments = await cf(`/accounts/${account}/workers/scripts/${PROD.name}/deployments`);
out.currentDeployment =
  deployments.error ??
  (deployments.deployments ?? []).slice(0, 2).map((d) => ({
    id: d.id,
    created: d.created_on,
    versions: d.versions,
    message: d.annotations?.["workers/message"],
  }));
const domains = await cf(`/accounts/${account}/workers/domains`);
out.customDomains =
  domains.error ?? domains.filter((d) => d.service === PROD.name).map((d) => d.hostname);
const zones = await cf(`/zones?name=tngo.tv`);
if (!zones.error && zones[0])
  out.routes = (await cf(`/zones/${zones[0].id}/workers/routes`))?.map?.(
    (r) => `${r.pattern} -> ${r.script}`,
  );
out.migrations = (
  await select("SELECT id, name, applied_at FROM d1_migrations ORDER BY id DESC LIMIT 3")
)?.[0]?.results;
out.tables = (
  await select("SELECT count(*) AS n FROM sqlite_master WHERE type='table'")
)?.[0]?.results?.[0]?.n;
const counts = await select(
  "SELECT (SELECT count(*) FROM channels) channels, (SELECT count(*) FROM official_channel_media) media, (SELECT count(*) FROM media_assets) assets, (SELECT count(*) FROM organization_memberships) members",
);
out.rowCounts = counts?.[0]?.results?.[0] ?? counts;
out.timeTravel = await cf(`/accounts/${account}/d1/database/${PROD.d1}/time_travel/bookmark`);
const db = await cf(`/accounts/${account}/d1/database/${PROD.d1}`);
out.databaseSizeMB = db.error ?? Math.round((db.file_size ?? 0) / 1e5) / 10;
console.log("PROD_INVENTORY " + JSON.stringify(out));
