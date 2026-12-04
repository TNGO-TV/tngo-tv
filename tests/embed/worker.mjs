// Runs the built Worker with isolated D1, static assets and local provider doubles.
import assert from "node:assert/strict";
import { publicWorker } from "../helpers/public-worker.mjs";
const store = "https://store.example";
const host = "https://localhost:14430";
const brandChannel = "channel_manufacturer_d0cdc8c13252ee71";
const clients = {
  first: {
    channelId: brandChannel,
    origins: [host],
    storeOrigin: store,
    zinzanKeySetting: "ZINZAN_FIRST_KEY",
  },
  second: { channelId: "two", origins: ["https://localhost:14431"] },
};
const videos = ["film", "offline", "other-film", "draft", "wrong-size", "unmeasured"];
const assetId = (id) => (videos.indexOf(id) + 1).toString(16).padStart(32, "0");
const bindings = {
  TNGO_EMBED_CLIENTS: JSON.stringify(clients),
  TNGO_ZINZAN_ENABLED: "true",
  ZINZAN_TIMELINE_URL: "https://timeline.example",
  ZINZAN_FIRST_KEY: "ZINZAN_FIRST_KEY",
  CLOUDFLARE_ACCOUNT_ID: "CLOUDFLARE_ACCOUNT_ID",
  CLOUDFLARE_STREAM_API_TOKEN: "CLOUDFLARE_STREAM_API_TOKEN",
  CLOUDFLARE_STREAM_CUSTOMER_CODE: "fixture",
};
let signingCalls = 0;
async function outbound(request) {
  const url = new URL(request.url);
  if (url.hostname === "api.cloudflare.com") {
    const video = videos.find(
      (id) =>
        url.pathname === `/client/v4/accounts/CLOUDFLARE_ACCOUNT_ID/stream/${assetId(id)}/token`,
    );
    signingCalls++;
    assert.ok(
      ["film", "offline", "other-film"].includes(video),
      "only authorized releases reach Stream",
    );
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
  return Response.json(
    {
      video_id: video,
      version: "revision-1",
      moments: [
        {
          id: "tripod",
          start_ms: 12000,
          end_ms: 18000,
          product: {
            sku: "CT-01",
            name: "COMPACT TRIPOD",
            price: { amount: "120.00", currency: "USD" },
            delivery: "2–3 business days",
            image_url: "https://cdn.store.example/tripod.png",
            detail_url: null,
          },
          add_to_cart_url: store + "/rig/cart/CT-01",
        },
      ],
    },
    { headers: { ETag: '"revision-1"', "Cache-Control": "public, max-age=60" } },
  );
}
let cleanup;
const mf = await publicWorker(
  {
    after(fn) {
      cleanup = fn;
    },
  },
  bindings,
  process.cwd(),
  outbound,
);
process.on("SIGTERM", async () => {
  await cleanup();
  process.exit(0);
});
try {
  const db = await mf.getD1Database("DB");
  await db
    .prepare(
      `INSERT INTO channels (id,organization_id,slug,name,channel_type,verification_status,publishing_status)
    VALUES ('two', 'org_tngo', 'two', 'two', 'creator', 'verified', 'active')`,
    )
    .run();
  for (const id of videos) {
    const channel = id === "other-film" ? "two" : brandChannel;
    await db
      .prepare(
        `INSERT INTO media_assets
      (id,organization_id,kind,status,video_provider,provider_asset_id,stream_access_policy,filename,mime_type,created_by)
      VALUES (?, 'org_tngo', 'video_master', 'ready', 'cloudflare_stream', ?, 'signed_required','proof.mp4','video/mp4','proof')`,
      )
      .bind(id, assetId(id))
      .run();
    if (id !== "unmeasured") {
      await db
        .prepare(
          `INSERT INTO media_asset_video_metadata
        (asset_id, organization_id, provider_asset_id, width, height, duration_ms, verified_at)
        VALUES (?, 'org_tngo', ?, ?, ?, 30000, CURRENT_TIMESTAMP)`,
        )
        .bind(id, assetId(id), id === "wrong-size" ? 1280 : 1920, id === "wrong-size" ? 720 : 1080)
        .run();
    }
    await db
      .prepare(
        `INSERT INTO official_channel_media
      (id,organization_id,channel_id,source_file_id,source_path,title,media_kind,mime_type,archive_asset_id,
       inclusion_status,release_status,public_approved_at)
      VALUES (?, 'org_tngo', ?, ?, 'proof.mp4','Official film','video','video/mp4',?, ?, ?, ?)`,
      )
      .bind(
        id,
        channel,
        id,
        id,
        id === "draft" ? "included_private" : "included_public",
        id === "draft" ? "draft_only" : "public_preview",
        id === "draft" ? null : "2026-01-01",
      )
      .run();
    await db
      .prepare(
        `INSERT INTO official_channel_media_playback (media_id,playback_status,source_kind)
      VALUES (?, 'stream_ready','cloudflare_stream')`,
      )
      .bind(id)
      .run();
    await db
      .prepare(
        `INSERT INTO media_uploads
      (id,organization_id,channel_id,asset_id,target_media_id,initiated_by,idempotency_key,initiation_request_sha256,
       manufacturer_name,title,content_category,rights_owner,rights_confirmed,music_rights_status,public_release_confirmed,
       filename,mime_type,byte_size,client_fingerprint_sha256,part_size,total_parts,storage_key,provider_upload_id,expires_at)
      VALUES (?, 'org_tngo', ?, ?, ?, 'proof', ?, 'proof', 'proof','Official film','film','proof',1,'owned',1,
       'proof.mp4','video/mp4',1,'proof',1,1,?,?,'2030-01-01')`,
      )
      .bind(id, channel, id, id, id, id, id)
      .run();
  }
  await db
    .prepare(
      `INSERT INTO official_channel_media_editorial_versions
    (id,media_id,version,curated_title,display_order,channel_section,card_artwork_path,status,created_by,approved_by,approved_at)
    VALUES ('review','film',1,'Official film',0,'Official films','/brands/pof/media/pof-rifle-lakeside.webp',
      'approved','proof','proof','2026-01-01')`,
    )
    .run();
  for (const [video, status] of [
    ["film", 200],
    ["wrong-size", 404],
    ["unmeasured", 404],
  ]) {
    const before = signingCalls;
    const signed = await mf.dispatchFetch(
      "http://localhost/api/v1/official-channel-media/" + video + "/playback",
    );
    assert.equal(signed.status, status);
    const result = await signed.json();
    if (status === 200) assert.ok(result.manifestUrl);
    else assert.equal(result.manifestUrl, undefined);
    assert.equal(signingCalls - before, status === 200 ? 1 : 0);
    const beforeEmbed = signingCalls;
    const embedded = await mf.dispatchFetch("http://localhost/embed/first/" + video, {
      headers: { "sec-fetch-dest": "iframe", referer: host + "/", accept: "text/html" },
    });
    assert.equal(embedded.status, status);
    await embedded.arrayBuffer();
    assert.equal(signingCalls - beforeEmbed, status === 200 ? 1 : 0);
  }
  console.log((await mf.ready).origin);
} catch (error) {
  await cleanup();
  throw error;
}
