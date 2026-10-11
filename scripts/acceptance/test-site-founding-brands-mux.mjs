// Founding brands and Mux.
//  1. Copies the four founding brand channels and their public media records from the
//     production database into the TEST database (production is only READ; rows already
//     in test are kept). On the test site only the three featured films per brand stay
//     public; the others become private drafts for the team to practise publishing.
//  2. Mux is linked to the main site (tngo.tv) only: removes any Mux key from the test
//     Worker and revokes the signing key that was made for it.
//  3. Sends each featured film (read from production) to Mux with SIGNED playback, from
//     its retained R2 original or, if absent, Cloudflare Stream's MP4 rendition. A film
//     Mux already holds (matched by its TNGO asset id) is never sent twice.
//  4. Waits for encoding and reports the Mux ids. No database is written with Mux data:
//     tngo.tv records them in its own release.
// Env: CLOUDFLARE_API_TOKEN, MUX_TOKEN_ID, MUX_TOKEN_SECRET
import { createHash, createHmac } from "node:crypto";

const PROD_D1 = "1a8c5a4d-d405-4d0f-a3f4-4a1d48318bb5", TEST_D1 = "a0993dfe-58e8-4121-b29c-7c368e64c58c";
const ORIGINAL_BUCKETS = ["tngo-tv", "tngo-media"], TEST_WORKER = "tngo-tv-test";
const BRANDS = ["pof-usa", "hardy-rifles", "archon-firearms", "grayboe-rifle-stocks"];
const cfToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
const muxAuth = "Basic " + Buffer.from(`${process.env.MUX_TOKEN_ID?.trim()}:${process.env.MUX_TOKEN_SECRET?.trim()}`).toString("base64");
if (!cfToken || !process.env.MUX_TOKEN_ID || !process.env.MUX_TOKEN_SECRET) throw new Error("CLOUDFLARE_API_TOKEN, MUX_TOKEN_ID and MUX_TOKEN_SECRET are required");
const evidence = { steps: [] };
const note = (step, detail = {}) => { evidence.steps.push({ step, ...detail }); console.log(`[brands-mux] ${step}`, JSON.stringify(detail)); };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function cf(path, init = {}) {
  const r = await fetch(`https://api.cloudflare.com/client/v4${path}`, { ...init, headers: { authorization: `Bearer ${cfToken}`, "content-type": "application/json", ...init.headers } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok || body.success === false) throw new Error(`Cloudflare ${path.split("?")[0]} ${r.status} ${JSON.stringify(body.errors ?? body).slice(0, 300)}`);
  return body.result;
}
const accountId = (await cf("/accounts"))[0].id;
async function d1(database, sql, params = []) {
  if (database === PROD_D1 && !/^\s*SELECT\b/i.test(sql)) throw new Error("Production is read-only here");
  if (![PROD_D1, TEST_D1].includes(database)) throw new Error("Unknown database");
  return (await cf(`/accounts/${accountId}/d1/database/${database}/query`, { method: "POST", body: JSON.stringify({ sql, params }) }))[0]?.results ?? [];
}
const prod = (sql, params) => d1(PROD_D1, sql, params), testDb = (sql, params) => d1(TEST_D1, sql, params);

// ---- 1. Copy the brand records (insert-if-absent; never overwrite test state) ----
const inList = values => values.map(v => `'${String(v).replace(/'/g, "''")}'`).join(",");
const channels = await prod(`SELECT * FROM channels WHERE organization_id='org_tngo' AND channel_type='manufacturer' AND slug IN (${inList(BRANDS)})`);
if (channels.length !== BRANDS.length) throw new Error(`Expected ${BRANDS.length} founding brand channels, found ${channels.length}`);
const channelIds = inList(channels.map(c => c.id));
const mediaIds = `SELECT id FROM official_channel_media WHERE channel_id IN (${channelIds})`;
const plan = [
  ["channels", `SELECT * FROM channels WHERE id IN (${channelIds})`],
  ["channel_relationship_disclosures", `SELECT * FROM channel_relationship_disclosures WHERE channel_id IN (${channelIds})`],
  ["channel_social_links", `SELECT * FROM channel_social_links WHERE channel_id IN (${channelIds})`],
  ["channel_studio_workspaces", `SELECT * FROM channel_studio_workspaces WHERE channel_id IN (${channelIds})`],
  ["media_assets", `SELECT * FROM media_assets WHERE id IN (SELECT archive_asset_id FROM official_channel_media WHERE channel_id IN (${channelIds}))`],
  ["official_channel_media", `SELECT * FROM official_channel_media WHERE channel_id IN (${channelIds})`],
  ["official_channel_media_presentation", `SELECT * FROM official_channel_media_presentation WHERE media_id IN (${mediaIds})`],
  ["official_channel_media_playback", `SELECT * FROM official_channel_media_playback WHERE media_id IN (${mediaIds})`],
  ["official_channel_media_editorial_versions", `SELECT * FROM official_channel_media_editorial_versions WHERE media_id IN (${mediaIds})`],
  ["official_channel_video_details", `SELECT * FROM official_channel_video_details WHERE media_id IN (${mediaIds})`],
  ["media_uploads", `SELECT * FROM media_uploads WHERE channel_id IN (${channelIds})`],
];
async function insertIfAbsent(table, row) {
  const data = { ...row };
  for (let attempt = 0; attempt < 8; attempt++) {
    const cols = Object.keys(data);
    try {
      await testDb(`INSERT OR IGNORE INTO ${table} (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`, Object.values(data));
      return "ok";
    } catch (error) {
      const message = String(error.message);
      const missing = message.match(/has no column named (\w+)/)?.[1];
      if (missing && missing in data) { delete data[missing]; continue; }
      if (/FOREIGN KEY/i.test(message) && (data.programme_id || data.episode_id)) { data.programme_id = null; data.episode_id = null; continue; }
      return message.slice(0, 160);
    }
  }
  return "gave up";
}
for (const [table, sql] of plan) {
  let rows;
  try { rows = await prod(sql); } catch (error) { note("copy-skipped", { table, reason: String(error.message).slice(0, 160) }); continue; }
  const results = [];
  for (const row of rows) results.push(await insertIfAbsent(table, row));
  const failed = results.filter(r => r !== "ok");
  note("copied", { table, rows: rows.length, failed: failed.length, firstFailure: failed[0] });
}

// ---- 2. Mux belongs to the main site only: the test Worker holds no Mux key ----
async function mux(path, init = {}) {
  const r = await fetch(`https://api.mux.com${path}`, { ...init, headers: { authorization: muxAuth, "content-type": "application/json", ...init.headers } });
  if (r.status === 204) return null;
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Mux ${init.method ?? "GET"} ${path.split("?")[0]} ${r.status} ${JSON.stringify(body.error ?? body).slice(0, 300)}`);
  return body.data;
}
const secretNames = (await cf(`/accounts/${accountId}/workers/scripts/${TEST_WORKER}/secrets`)).map(s => s.name);
for (const name of ["MUX_SIGNING_KEY_ID", "MUX_SIGNING_PRIVATE_KEY"]) if (secretNames.includes(name)) {
  await cf(`/accounts/${accountId}/workers/scripts/${TEST_WORKER}/secrets/${name}`, { method: "DELETE" });
  note("test-worker-mux-secret-removed", { name });
}
// The signing key made earlier for the test site; its private half lived only on the test Worker.
const TEST_SIGNING_KEY = "01ky3jy7wxBLBqSjTARuSJK5cX1TZi8HnYNUmSJ027XIo";
try { await mux(`/system/v1/signing-keys/${TEST_SIGNING_KEY}`, { method: "DELETE" }); note("test-signing-key-revoked"); }
catch (error) { note("test-signing-key-revoke", { result: String(error.message).slice(0, 100) }); }

// ---- 3. Send originals to Mux ----
// R2 S3 credentials derive from the API token: access key = token id, secret = SHA-256 of the token.
let tokenId;
for (const path of ["/user/tokens/verify", `/accounts/${accountId}/tokens/verify`]) { try { tokenId = (await cf(path)).id; break; } catch {} }
if (!tokenId) throw new Error("Could not identify the Cloudflare token for R2 read links");
const r2Secret = createHash("sha256").update(cfToken).digest("hex");
function presignGet(bucket, key, seconds = 6 * 3600, extra = {}) {
  const host = `${accountId}.r2.cloudflarestorage.com`, now = new Date();
  const date = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""), day = date.slice(0, 8);
  const scope = `${day}/auto/s3/aws4_request`;
  const path = `/${bucket}/` + (key ? key.split("/").map(encodeURIComponent).join("/") : "");
  const query = new URLSearchParams({ "X-Amz-Algorithm": "AWS4-HMAC-SHA256", "X-Amz-Credential": `${tokenId}/${scope}`, "X-Amz-Date": date, "X-Amz-Expires": String(seconds), "X-Amz-SignedHeaders": "host", ...extra });
  query.sort();
  const canonicalQuery = query.toString().replace(/\+/g, "%20");
  const canonical = ["GET", path, canonicalQuery, `host:${host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", date, scope, createHash("sha256").update(canonical).digest("hex")].join("\n");
  const hmac = (k, v) => createHmac("sha256", k).update(v).digest();
  const signingKey = hmac(hmac(hmac(hmac("AWS4" + r2Secret, day), "auto"), "s3"), "aws4_request");
  return `https://${host}${path}?${canonicalQuery}&X-Amz-Signature=${createHmac("sha256", signingKey).update(toSign).digest("hex")}`;
}

// Owner decision: each brand shows its three featured films (the template layout).
// The brand's other films stay as private drafts on the test site so the team can
// practise uploading and publishing them.
const { readFile } = await import("node:fs/promises");
const config = await readFile(new URL("../../lib/domain/manufacturer-channels.ts", import.meta.url), "utf8");
const featured = [...config.matchAll(/featuredVideoIds:\s*\[([^\]]*)\]/g)].flatMap(m => [...m[1].matchAll(/"(official_media_[a-f0-9]+)"/g)].map(x => x[1]));
if (featured.length < 4) throw new Error("Featured films not found in the channel configuration");
const hidden = await testDb(`UPDATE official_channel_media SET inclusion_status='source_alias_private', release_status='draft_only'
  WHERE channel_id IN (${channelIds}) AND media_kind='video' AND inclusion_status='included_public' AND id NOT IN (${inList(featured)})`);
note("featured-only", { featured: featured.length, otherFilmsMadePrivateDrafts: (await testDb(`SELECT count(*) AS n FROM official_channel_media
  WHERE channel_id IN (${channelIds}) AND media_kind='video' AND release_status='draft_only' AND id NOT IN (${inList(featured)})`))[0].n });
void hidden;
// Only films cleared in data/mux-approved-originals.json (brand originals, no Custom Nation or
// Tactical Nation edits) are sent. Featured films read from PRODUCTION (read-only).
const approved = JSON.parse(await readFile(new URL("../../data/mux-approved-originals.json", import.meta.url), "utf8")).approved ?? [];
note("approved-originals", { approved: approved.length, featured: featured.length });
const candidates = await prod(`SELECT ma.id, ma.storage_key AS storageKey, ma.filename, ma.byte_size AS bytes,
    CASE WHEN ma.video_provider = 'cloudflare_stream' THEN ma.provider_asset_id END AS streamUid, ocm.id AS mediaId,
    (SELECT p.preview_path FROM official_channel_media_playback p WHERE p.media_id = ocm.id AND p.source_kind = 'public_site_asset') AS publicPath
  FROM official_channel_media ocm JOIN media_assets ma ON ma.id = ocm.archive_asset_id
  WHERE ocm.channel_id IN (${channelIds}) AND ocm.media_kind = 'video' AND ocm.inclusion_status = 'included_public'
    AND ocm.release_status = 'public_preview' AND ocm.id IN (${inList(featured)}) GROUP BY ma.id`);
const films = candidates.filter(film => approved.includes(film.mediaId));
const existing = new Map();
for (let page = 1; page < 50; page++) {
  const assets = await mux(`/video/v1/assets?limit=100&page=${page}`);
  for (const asset of assets) if (asset.passthrough) existing.set(asset.passthrough, asset);
  if (assets.length < 100) break;
}
let sent = 0; const unreadable = [];
async function streamDownloadUrl(uid) {
  if (!/^[a-f0-9]{32}$/.test(uid)) throw new Error("bad uid");
  const base = `/accounts/${accountId}/stream/${uid}`;
  let downloads = await cf(`${base}/downloads`).catch(() => ({}));
  if (!downloads?.default) downloads = await cf(`${base}/downloads`, { method: "POST", body: "{}" });
  for (let i = 0; i < 80 && downloads.default?.status !== "ready"; i++) { await sleep(15000); downloads = await cf(`${base}/downloads`); }
  if (downloads.default?.status !== "ready") throw new Error("download not ready " + downloads.default?.status);
  const token = (await cf(`${base}/token`, { method: "POST", body: JSON.stringify({ downloadable: true, exp: Math.floor(Date.now() / 1000) + 6 * 3600 }) })).token;
  const url = new URL(downloads.default.url);
  url.pathname = url.pathname.replace(uid, token);
  const probe = await fetch(url, { headers: { range: "bytes=0-0" } });
  await probe.arrayBuffer().catch(() => {});
  if (!probe.ok) throw new Error("download link " + probe.status);
  return url.toString();
}
// Diagnostic: what the original buckets hold under the ingest prefix (names only).
for (const bucket of ORIGINAL_BUCKETS) {
  const r = await fetch(presignGet(bucket, "", 600, { "list-type": "2", "max-keys": "5" }));
  const xml = await r.text();
  note("bucket-sample", { bucket, status: r.status, keys: [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map(m => m[1]).slice(0, 5), count: (xml.match(/<KeyCount>(\d+)/) ?? [])[1] });
}
// Start any Stream MP4 renditions up front so they prepare in parallel.
for (const film of films) {
  if (existing.has(film.id) || !/^[a-f0-9]{32}$/.test(film.streamUid ?? "")) continue;
  const base = `/accounts/${accountId}/stream/${film.streamUid}/downloads`;
  try { const d = await cf(base); if (!d?.default) await cf(base, { method: "POST", body: "{}" }); }
  catch (error) { try { await cf(base, { method: "POST", body: "{}" }); } catch (e) { note("stream-download-start-failed", { asset: film.id, reason: String(e.message).slice(0, 160) }); } }
}
for (const film of films) {
  if (existing.has(film.id)) continue;
  let url = null; const statuses = [];
  for (const bucket of ORIGINAL_BUCKETS) {
    const candidate = presignGet(bucket, film.storageKey);
    const head = await fetch(candidate, { headers: { range: "bytes=0-0" } });
    await head.arrayBuffer().catch(() => {});
    statuses.push(`${bucket}:${head.status}`);
    if (head.ok) { url = candidate; break; }
  }
  if (!url && film.streamUid) {
    // The retained original is not in this account's R2. Use the best rendition
    // Cloudflare Stream already holds (an MP4 download behind a short-lived signed token).
    try { url = await streamDownloadUrl(film.streamUid); statuses.push("stream:ok"); }
    catch (error) { statuses.push("stream:" + String(error.message).slice(0, 120)); }
  }
  if (!url && /^\/[a-z0-9/_-]+\.mp4$/.test(film.publicPath ?? "")) {
    // Already public on tngo.tv as a site file (no Stream copy exists).
    const candidate = `https://tngo.tv${film.publicPath}`;
    const probe = await fetch(candidate, { headers: { range: "bytes=0-0" } }); await probe.arrayBuffer().catch(() => {});
    statuses.push(`site:${probe.status}`); if (probe.ok) url = candidate;
  }
  if (!url) { unreadable.push({ asset: film.id, statuses }); continue; }
  const created = await mux("/video/v1/assets", { method: "POST", body: JSON.stringify({
    inputs: [{ url }], playback_policies: ["signed"], video_quality: "basic", passthrough: film.id,
    meta: { external_id: film.id, title: String(film.filename).slice(0, 100) } }) });
  existing.set(film.id, created); sent++;
}
note("sent-to-mux", { films: films.length, newlySent: sent, unreadable: unreadable.length, firstUnreadable: unreadable[0] });

// ---- 4. Wait for encoding. Nothing is written to any database here: the main site
// records these Mux playback ids when the release to tngo.tv is made.
const deadline = Date.now() + 40 * 60 * 1000;
const results = {}, mapping = [];
for (const film of films) {
  let asset = existing.get(film.id);
  if (!asset) continue;
  while (asset.status === "preparing" && Date.now() < deadline) { await sleep(15000); asset = await mux(`/video/v1/assets/${asset.id}`); }
  results[film.id] = asset.status;
  if (asset.status !== "ready") continue;
  let playback = asset.playback_ids?.find(p => p.policy === "signed");
  if (!playback) playback = await mux(`/video/v1/assets/${asset.id}/playback-ids`, { method: "POST", body: JSON.stringify({ policy: "signed" }) });
  const track = asset.tracks?.find(t => t.type === "video");
  mapping.push({ media: film.mediaId, asset: film.id, mux: asset.id, playback: playback.id, seconds: Math.round(Number(asset.duration ?? 0)), size: track ? `${track.max_width}x${track.max_height}` : null });
}
const tally = Object.values(results).reduce((acc, s) => ({ ...acc, [s]: (acc[s] ?? 0) + 1 }), {});
note("mux-status", tally);
note("mux-ready-films", { films: mapping });
evidence.result = mapping.length === films.length ? (films.length ? "PASS" : "NOTHING_APPROVED_YET") : "INCOMPLETE";
console.log("BRANDS_MUX_EVIDENCE " + JSON.stringify(evidence));
if (evidence.result === "INCOMPLETE") process.exitCode = 1;
