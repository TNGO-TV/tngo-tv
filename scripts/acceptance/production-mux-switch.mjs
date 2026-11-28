// Switches the approved founding-brand films on tngo.tv from Cloudflare Stream to Mux.
//  - Only films listed in data/mux-approved-originals.json, and only when their Mux copy is
//    ready with a signed playback id.
//  - Records a D1 Time Travel bookmark first, and the previous values of every changed row.
//  - Gives the production Worker a Mux signing key (hosted secrets; never printed).
//  - Checks each film's playback on tngo.tv afterwards and switches any film that does not
//    play back to its previous source automatically.
// Env: CLOUDFLARE_API_TOKEN, MUX_TOKEN_ID, MUX_TOKEN_SECRET.
import { readFile } from "node:fs/promises";
import { createPrivateKey } from "node:crypto";

const PROD_D1 = "1a8c5a4d-d405-4d0f-a3f4-4a1d48318bb5";
const WORKER = "tngo-tv";
const SITE = "https://tngo.tv";
const cfToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
const muxAuth =
  "Basic " +
  Buffer.from(
    `${process.env.MUX_TOKEN_ID?.trim()}:${process.env.MUX_TOKEN_SECRET?.trim()}`,
  ).toString("base64");
if (!cfToken || !process.env.MUX_TOKEN_ID || !process.env.MUX_TOKEN_SECRET)
  throw new Error("CLOUDFLARE_API_TOKEN, MUX_TOKEN_ID and MUX_TOKEN_SECRET are required");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const evidence = { films: {}, problems: [] };

async function cf(path, init = {}) {
  const r = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${cfToken}`,
      "content-type": "application/json",
      ...init.headers,
    },
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok || body.success === false)
    throw new Error(
      `Cloudflare ${path.split("?")[0]} ${r.status} ${JSON.stringify(body.errors ?? body).slice(0, 200)}`,
    );
  return body.result;
}
async function mux(path, init = {}) {
  const r = await fetch(`https://api.mux.com${path}`, {
    ...init,
    headers: { authorization: muxAuth, "content-type": "application/json", ...init.headers },
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok)
    throw new Error(
      `Mux ${path.split("?")[0]} ${r.status} ${JSON.stringify(body.error ?? body).slice(0, 200)}`,
    );
  return body.data;
}
const account = (await cf("/accounts"))[0].id;
const db = async (sql, params = []) =>
  (
    await cf(`/accounts/${account}/d1/database/${PROD_D1}/query`, {
      method: "POST",
      body: JSON.stringify({ sql, params }),
    })
  )[0]?.results ?? [];

async function playback(mediaId) {
  const r = await fetch(`${SITE}/api/v1/official-channel-media/${mediaId}/playback`, {
    cache: "no-store",
  });
  const body = await r.json().catch(() => ({}));
  const url = body.manifestUrl ?? "";
  let hls = false;
  if (url) {
    const m = await fetch(url, { signal: AbortSignal.timeout(20000) });
    hls = (await m.text()).startsWith("#EXTM3U");
  }
  return {
    status: r.status,
    provider: url.startsWith("https://stream.mux.com/") ? "mux" : url ? "cloudflare_stream" : null,
    hls,
  };
}

// 1. The films and their current state.
const approved =
  JSON.parse(
    await readFile(new URL("../../data/mux-approved-originals.json", import.meta.url), "utf8"),
  ).approved ?? [];
const list = approved.map((id) => `'${id.replace(/[^a-z0-9_]/g, "")}'`).join(",");
const rows =
  await db(`SELECT ocm.id AS mediaId, ocm.archive_asset_id AS assetId, ma.video_provider AS videoProvider, ma.provider_asset_id AS providerAssetId,
  ma.stream_access_policy AS policy, ma.status AS assetStatus, p.source_kind AS sourceKind, p.playback_status AS playbackStatus
  FROM official_channel_media ocm JOIN media_assets ma ON ma.id = ocm.archive_asset_id
  LEFT JOIN official_channel_media_playback p ON p.media_id = ocm.id WHERE ocm.id IN (${list})`);

// 2. Their Mux copies (matched by passthrough = TNGO asset id).
const muxAssets = new Map();
for (let page = 1; page < 50; page++) {
  const assets = await mux(`/video/v1/assets?limit=100&page=${page}`);
  for (const a of assets) if (a.passthrough) muxAssets.set(a.passthrough, a);
  if (assets.length < 100) break;
}
const plan = [];
for (const row of rows) {
  const asset = muxAssets.get(row.assetId);
  const signed = asset?.playback_ids?.find((p) => p.policy === "signed");
  const before = await playback(row.mediaId);
  evidence.films[row.mediaId] = { before, previous: row };
  if (asset?.status !== "ready" || !signed) {
    evidence.films[row.mediaId].skipped = `Mux copy ${asset ? asset.status : "missing"}`;
    continue;
  }
  plan.push({
    ...row,
    muxAssetId: asset.id,
    playbackId: signed.id,
    durationMs: Math.round((asset.duration ?? 0) * 1000) || null,
    aspectRatio: asset.aspect_ratio ?? null,
  });
}
evidence.planned = plan.length;
if (!plan.length) throw new Error("No film has a ready Mux copy");

// 3. Restore point.
evidence.bookmark = (
  await cf(`/accounts/${account}/d1/database/${PROD_D1}/time_travel/bookmark`)
).bookmark;

// 4. Signing key on the production Worker (created once; kept if already present).
const secretNames = (await cf(`/accounts/${account}/workers/scripts/${WORKER}/secrets`)).map(
  (s) => s.name,
);
if (
  !secretNames.includes("MUX_SIGNING_KEY_ID") ||
  !secretNames.includes("MUX_SIGNING_PRIVATE_KEY")
) {
  const key = await mux("/system/v1/signing-keys", { method: "POST" });
  const pem = Buffer.from(key.private_key, "base64").toString("utf8");
  const pkcs8 = createPrivateKey(pem).export({ type: "pkcs8", format: "der" }).toString("base64");
  for (const [name, text] of [
    ["MUX_SIGNING_KEY_ID", key.id],
    ["MUX_SIGNING_PRIVATE_KEY", pkcs8],
  ]) {
    await cf(`/accounts/${account}/workers/scripts/${WORKER}/secrets`, {
      method: "PUT",
      body: JSON.stringify({ name, text, type: "secret_text" }),
    });
  }
  evidence.signingKey = "created and saved on tngo.tv";
} else evidence.signingKey = "already present";

// 5. Switch each film's records to Mux.
for (const f of plan) {
  await db(
    `INSERT INTO media_asset_mux_playback (asset_id, mux_asset_id, playback_id, playback_policy, status, duration_ms, aspect_ratio)
    VALUES (?, ?, ?, 'signed', 'ready', ?, ?)
    ON CONFLICT(asset_id) DO UPDATE SET mux_asset_id = excluded.mux_asset_id, playback_id = excluded.playback_id, status = 'ready',
      duration_ms = excluded.duration_ms, aspect_ratio = excluded.aspect_ratio, updated_at = CURRENT_TIMESTAMP`,
    [f.assetId, f.muxAssetId, f.playbackId, f.durationMs, f.aspectRatio],
  );
  await db(
    `UPDATE media_assets SET video_provider = 'mux', provider_asset_id = ?, stream_access_policy = 'signed_required' WHERE id = ?`,
    [f.muxAssetId, f.assetId],
  );
  await db(
    `UPDATE official_channel_media_playback SET source_kind = 'mux', playback_status = 'stream_ready', updated_at = CURRENT_TIMESTAMP WHERE media_id = ?`,
    [f.mediaId],
  );
}

// 6. Check every film on tngo.tv; put back any film that does not play from Mux.
await sleep(30000);
for (const f of plan) {
  let after = await playback(f.mediaId);
  for (let i = 0; i < 3 && !(after.provider === "mux" && after.hls); i++) {
    await sleep(10000);
    after = await playback(f.mediaId);
  }
  evidence.films[f.mediaId].after = after;
  if (after.provider === "mux" && after.hls) continue;
  await db(
    `UPDATE media_assets SET video_provider = ?, provider_asset_id = ?, stream_access_policy = ? WHERE id = ?`,
    [f.videoProvider, f.providerAssetId, f.policy, f.assetId],
  );
  await db(
    `UPDATE official_channel_media_playback SET source_kind = ?, playback_status = ?, updated_at = CURRENT_TIMESTAMP WHERE media_id = ?`,
    [f.sourceKind ?? "none", f.playbackStatus ?? "awaiting_private_archive", f.mediaId],
  );
  evidence.films[f.mediaId].restored = true;
  evidence.problems.push(
    `${f.mediaId}: did not play from Mux (${JSON.stringify(after)}); restored to ${f.sourceKind}`,
  );
}
const summary = Object.fromEntries(
  Object.entries(evidence.films).map(([id, v]) => [
    id.slice(-8),
    `${v.before?.provider ?? "-"}→${v.after?.provider ?? v.skipped ?? "-"}${v.restored ? " (restored)" : ""}`,
  ]),
);
console.log(
  "MUX_SWITCH " +
    JSON.stringify({
      planned: evidence.planned,
      signingKey: evidence.signingKey,
      bookmark: evidence.bookmark,
      films: summary,
      problems: evidence.problems,
    }),
);
if (evidence.problems.length) process.exitCode = 1;
