// Runs the built Worker with isolated D1, static assets and local provider doubles.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { unstable_splitSqlQuery } from "wrangler";
import { Miniflare } from "miniflare";

const store = "https://store.example";
const host = "https://localhost:14430";
const brandChannel = "channel_manufacturer_d0cdc8c13252ee71";
const clients = {
  first: { channelId: brandChannel, origins: [host], storeOrigin: store, zinzanKeySetting: "ZINZAN_FIRST_KEY" },
  second: { channelId: "two", origins: ["https://localhost:14431"] },
};
const videos = ["film", "offline", "other-film", "draft"];
const assetId = id => (videos.indexOf(id) + 1).toString(16).padStart(32, "0");
const serverDir = resolve("dist/server");
const config = JSON.parse(await readFile(resolve(serverDir, "wrangler.json"), "utf8"));
const files = await readdir(serverDir, { recursive: true });
const modules = [config.main, ...files.filter(file => file !== config.main && file.endsWith(".js"))]
  .map(file => ({ type: "ESModule", path: resolve(serverDir, file) }));
const options = {
  host: "127.0.0.1", port: 0, modules, modulesRoot: serverDir,
  compatibilityFlags: config.compatibility_flags, compatibilityDate: config.compatibility_date,
  d1Databases: ["DB"], name: "tngo-embed-proof",
  assets: { directory: resolve("dist/client"), binding: "ASSETS", routerConfig: { has_user_worker: true } },
  bindings: {
    TNGO_EMBED_CLIENTS: JSON.stringify(clients), TNGO_ZINZAN_ENABLED: "true",
    ZINZAN_TIMELINE_URL: "https://timeline.example", ZINZAN_FIRST_KEY: "ZINZAN_FIRST_KEY",
    CLOUDFLARE_ACCOUNT_ID: "CLOUDFLARE_ACCOUNT_ID", CLOUDFLARE_STREAM_API_TOKEN: "CLOUDFLARE_STREAM_API_TOKEN",
    CLOUDFLARE_STREAM_CUSTOMER_CODE: "fixture",
  },
  async outboundService(request) {
    const url = new URL(request.url);
    if (url.hostname === "api.cloudflare.com") {
      const video = videos.find(id => url.pathname === `/client/v4/accounts/CLOUDFLARE_ACCOUNT_ID/stream/${assetId(id)}/token`);
      assert.ok(["film", "offline", "other-film"].includes(video), "only authorized releases reach Stream");
      assert.equal(request.method, "POST");
      const { exp, downloadable } = await request.json();
      assert.ok(exp > Date.now() / 1000);
      assert.equal(downloadable, false);
      // A reserved DNS name is only a routing label in the intercepted HLS fixture.
      return Response.json({ success: true, result: { token: "media.fixture.invalid" } });
    }
    assert.equal(url.origin, "https://timeline.example");
    assert.equal(url.pathname, "/v1/zinzan/timeline");
    assert.equal(request.method, "GET");
    assert.equal(request.headers.get("origin"), host);
    assert.equal(request.headers.get("x-zinzan-key"), "ZINZAN_FIRST_KEY");
    const video = url.searchParams.get("video");
    if (video === "offline") return new Response(null, { status: 503 });
    assert.equal(video, "film");
    return Response.json({ video_id: video, version: "revision-1", moments: [{
      id: "tripod", start_ms: 12000, end_ms: 18000, product: {
        sku: "CT-01", name: "COMPACT TRIPOD", price: { amount: "120.00", currency: "USD" },
        delivery: "2–3 business days", image_url: "https://cdn.store.example/tripod.png", detail_url: null,
      }, add_to_cart_url: store + "/rig/cart/CT-01",
    }] }, { headers: { ETag: '"revision-1"', "Cache-Control": "public, max-age=60" } });
  },
};
const mf = new Miniflare(options);
process.on("SIGTERM", async () => { await mf.dispose(); process.exit(0); });
try {
  const db = await mf.getD1Database("DB");
  for (const file of (await readdir("drizzle")).filter(name => name.endsWith(".sql")).sort()) {
    const sql = await readFile(resolve("drizzle", file), "utf8");
    const statements = unstable_splitSqlQuery(sql).filter(s => s.trim());
    try {
      await db.batch(statements.map(s => db.prepare(s)));
      if (file.startsWith("0000_")) {
        await db.prepare("INSERT INTO organizations (id,slug,name,kind) VALUES ('org_tngo','proof','Proof','platform')").run();
      }
    } catch (error) { throw new Error(file, { cause: error }); }
  }
  await db.prepare(`INSERT INTO channels (id,organization_id,slug,name,channel_type,verification_status,publishing_status)
    VALUES ('two', 'org_tngo', 'two', 'two', 'creator', 'verified', 'active')`).run();
  for (const id of videos) {
    const channel = id === "other-film" ? "two" : brandChannel;
    await db.prepare(`INSERT INTO media_assets
      (id,organization_id,kind,status,video_provider,provider_asset_id,stream_access_policy,filename,mime_type,created_by)
      VALUES (?, 'org_tngo', 'video_master', 'ready', 'cloudflare_stream', ?, 'signed_required','proof.mp4','video/mp4','proof')`)
      .bind(id, assetId(id)).run();
    await db.prepare(`INSERT INTO official_channel_media
      (id,organization_id,channel_id,source_file_id,source_path,title,media_kind,mime_type,archive_asset_id,
       inclusion_status,release_status,public_approved_at)
      VALUES (?, 'org_tngo', ?, ?, 'proof.mp4','Official film','video','video/mp4',?, ?, ?, ?)`)
      .bind(id, channel, id, id, id === "draft" ? "included_private" : "included_public",
        id === "draft" ? "draft_only" : "public_preview", id === "draft" ? null : "2026-01-01").run();
    await db.prepare(`INSERT INTO official_channel_media_playback (media_id,playback_status,source_kind)
      VALUES (?, 'stream_ready','cloudflare_stream')`).bind(id).run();
    await db.prepare(`INSERT INTO media_uploads
      (id,organization_id,channel_id,asset_id,target_media_id,initiated_by,idempotency_key,initiation_request_sha256,
       manufacturer_name,title,content_category,rights_owner,rights_confirmed,music_rights_status,public_release_confirmed,
       filename,mime_type,byte_size,client_fingerprint_sha256,part_size,total_parts,storage_key,provider_upload_id,expires_at)
      VALUES (?, 'org_tngo', ?, ?, ?, 'proof', ?, 'proof', 'proof','Official film','film','proof',1,'owned',1,
       'proof.mp4','video/mp4',1,'proof',1,1,?,?,'2030-01-01')`).bind(id, channel, id, id, id, id, id).run();
  }
  await db.prepare(`INSERT INTO official_channel_media_editorial_versions
    (id,media_id,version,curated_title,display_order,channel_section,card_artwork_path,status,created_by,approved_by,approved_at)
    VALUES ('review','film',1,'Official film',0,'Official films','/brands/pof/media/pof-rifle-lakeside.webp',
      'approved','proof','proof','2026-01-01')`).run();
  console.log((await mf.ready).origin);
} catch (error) {
  await mf.dispose();
  throw error;
}
