import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPairSync } from "node:crypto";
import { insert, load, studiosFixture } from "./helpers/studios-fixture.mjs";

const OWNER = "owner@fixture.test";
const LATER = () => new Date(Date.now() + 86_400_000).toISOString();

async function setup() {
  const f = await studiosFixture();
  const db = f.db;
  const { raw } = f;
  const mux = { status: "idle", calls: 0, assets: {} };
  const api = () => ({
    async getLiveStream() {
      mux.calls++;
      if (mux.fail) throw new Error("MUX_UNAVAILABLE");
      return {
        id: "input",
        status: mux.status,
        playback_ids: [{ id: "LivePicture0001", policy: "signed" }],
        recent_asset_ids: Object.keys(mux.assets),
      };
    },
    getAsset: async (id) => mux.assets[id],
  });
  const stored = new Map();
  const env = {
    MUX_SIGNING_KEY_ID: "ShowSigning0001",
    MUX_SIGNING_PRIVATE_KEY: generateKeyPairSync("rsa", { modulusLength: 2048 })
      .privateKey.export({ type: "pkcs8", format: "der" })
      .toString("base64"),
    BUCKET: {
      put: async (key, body) => stored.set(key, body),
      get: async (key) => stored.get(key),
    },
    IMAGES: {
      input: () => ({
        transform: () => ({ output: async () => ({ response: () => new Response("webp") }) }),
      }),
    },
  };
  const shows = await load("lib/server/live-shows.ts", {
    env,
    getD1: () => db,
    ...(await load("lib/domain/live-shopping.ts")),
    ...(await load("lib/domain/news-image.ts")),
    ...(await load("lib/server/crypto.ts")),
    ...(await load("lib/server/mux-playback.ts", { env })),
    createMuxApi: () => {
      throw new Error("Tests pass their own Mux");
    },
    muxCredentials: () => ({}),
  });
  if (!raw.prepare("SELECT 1 FROM channels WHERE id='channel_tngo_originals'").get())
    insert(raw, "channels", {
      id: "channel_tngo_originals",
      organization_id: "org_tngo",
      slug: "tngo-originals",
      name: "TNGO Originals",
      channel_type: "platform",
    });
  for (const [id, price, regular, stock, ffl] of [
    ["rifle", 209500, 230000, 6, 1],
    ["cap", 2500, 2000, 0, 0],
  ])
    raw
      .prepare(
        "INSERT INTO shop_products(id,slug,title,price_minor,compare_at_minor,currency,stock,status,requires_ffl) VALUES(?,?,?,?,?,'USD',?,'published',?)",
      )
      .run(id, id, id, price, regular, stock, ffl);
  for (const name of ["Alex", "Sam"])
    insert(raw, "social_profiles", {
      id: name,
      account_user_id: `account-${name}`,
      type: "viewer",
      name,
      privacy: "public",
      status: "active",
      interests_json: "[]",
    });

  /** A published show whose camera feed was started from Studio. */
  async function started(status = "forwarding") {
    const { id } = await shows.saveShow(
      {
        title: "At the bench",
        host: "Dana",
        brand: "POF USA",
        startsAt: LATER(),
        productIds: ["rifle", "cap"],
      },
      OWNER,
    );
    raw.prepare("UPDATE live_shows SET image_key='live-shows/x/0123456789abcdef.webp'").run();
    const eventId = `event-${id}`;
    raw
      .prepare(
        `INSERT INTO broadcast_events(id,organization_id,channel_id,title,source_type,content_policy,status,provider_input_id,create_idempotency_key,create_request_sha256,created_by,updated_by,created_at,updated_at)
         VALUES(?,'org_tngo','channel_tngo_originals','At the bench','live_encoder','firearm_handling','prepared','input',?,?,?,?,'now','now')`,
      )
      .run(eventId, eventId, "0".repeat(64), OWNER, OWNER);
    await shows.changeShow(id, { action: "publish" }, OWNER, api);
    await shows.changeShow(id, { action: "attach_camera", eventId }, OWNER, api);
    setStatus(id, status);
    return id;
  }
  const setStatus = (id, status) =>
    raw
      .prepare("UPDATE broadcast_events SET status=?,version=version+1 WHERE id=?")
      .run(status, `event-${id}`);
  const nextCheck = () => raw.prepare("UPDATE live_shows SET stream_checked_at=NULL").run();
  return { shows, raw, mux, api, started, setStatus, nextCheck, stored };
}
const refused = (code) => (error) => error.code === code;

test("a show is on air only while Mux says its picture is arriving", async () => {
  const f = await setup();
  const id = await f.started();

  // Started in Studio, but the camera sends nothing yet: still on the schedule, not live.
  let programme = await f.shows.showProgramme(f.api);
  assert.equal(programme.live, null);
  assert.deepEqual(
    programme.schedule.map((show) => show.id),
    [id],
  );
  await assert.rejects(f.shows.showManifest(id, f.api), refused("SHOW_NOT_FOUND"));

  f.mux.status = "active";
  f.nextCheck();
  programme = await f.shows.showProgramme(f.api);
  assert.equal(programme.live.id, id);
  assert.deepEqual(programme.schedule, []);
  const url = new URL(await f.shows.showManifest(id, f.api));
  assert.equal(url.pathname, "/LivePicture0001.m3u8");
  const claims = JSON.parse(
    Buffer.from(url.searchParams.get("token").split(".")[1], "base64url").toString(),
  );
  assert.ok(claims.exp - Date.now() / 1000 > 7 * 3600, "the picture lasts as long as a show");

  f.mux.status = "idle";
  f.nextCheck();
  assert.equal((await f.shows.showProgramme(f.api)).live, null);
});

test("many viewers cause one question to Mux, and a failed answer keeps the show on", async () => {
  const f = await setup();
  await f.started();
  f.mux.status = "active";
  await f.shows.liveShow(f.api);
  const asked = f.mux.calls;
  await Promise.all(Array.from({ length: 20 }, () => f.shows.liveShow(f.api)));
  assert.equal(f.mux.calls, asked);

  f.nextCheck();
  f.mux.fail = true;
  assert.ok(await f.shows.liveShow(f.api));
});

test("prices and stock are the store's own, and the host's choice is on screen", async () => {
  const f = await setup();
  const id = await f.started();
  f.mux.status = "active";
  let live = await f.shows.liveShow(f.api);
  assert.equal(live.currentProductId, "rifle");
  assert.deepEqual(
    live.products.map((p) => [p.id, p.priceMinor, p.regularPriceMinor, p.stock, p.requiresFfl]),
    [
      ["rifle", 209500, 230000, 6, true],
      ["cap", 2500, undefined, 0, false],
    ],
  );
  await f.shows.changeShow(id, { action: "show_product", productId: "cap" }, OWNER, f.api);
  f.raw.prepare("UPDATE shop_products SET stock=5 WHERE id='rifle'").run();
  live = await f.shows.liveShow(f.api);
  assert.equal(live.currentProductId, "cap");
  assert.equal(live.products[0].stock, 5);
  // A product taken out of the store leaves the show too.
  f.raw.prepare("UPDATE shop_products SET status='draft' WHERE id='cap'").run();
  live = await f.shows.liveShow(f.api);
  assert.equal(live.currentProductId, "rifle");
  await assert.rejects(
    f.shows.changeShow(id, { action: "show_product", productId: "other" }, OWNER, f.api),
    refused("SHOW_PRODUCT_INVALID"),
  );
});

test("the chat is open only during the show, refuses links, and can be moderated", async () => {
  const f = await setup();
  const id = await f.started();
  const alex = { id: "Alex", name: "Alex" };
  await assert.rejects(
    f.shows.sendShowMessage(id, alex, "Hello", f.api),
    refused("SHOW_NOT_ON_AIR"),
  );
  f.mux.status = "active";
  f.nextCheck();
  for (const bad of [
    "",
    "  ",
    null,
    "x".repeat(281),
    "see https://spam.example",
    "buy at spam.shop",
  ])
    await assert.rejects(
      f.shows.sendShowMessage(id, alex, bad, f.api),
      refused("SHOW_MESSAGE_INVALID"),
    );
  const first = await f.shows.sendShowMessage(id, alex, " Does it  run 5.56? ", f.api);
  assert.equal(first.text, "Does it run 5.56?");
  await f.shows.sendShowMessage(id, { id: "Sam", name: "Sam" }, "Rude", f.api);
  await f.shows.changeShow(id, { action: "reply", text: "Yes, 5.56 NATO." }, OWNER, f.api);
  const read = async () =>
    (await f.shows.liveShow(f.api)).messages.map((m) => [m.name, m.text, m.host]);
  const all = await read();
  assert.equal(all.length, 3);
  assert.ok(all.some(([name, , host]) => name === "Dana" && host));

  const rude = f.raw.prepare("SELECT id FROM live_show_messages WHERE body='Rude'").get().id;
  await f.shows.reportShowMessage(id, rude, "Alex");
  await f.shows.reportShowMessage(id, rude, "Alex");
  const desk = await f.shows.studioShows(f.api);
  assert.equal(desk.shows[0].messages.find((m) => m.id === rude).reports, 1);
  await f.shows.changeShow(id, { action: "remove_message", messageId: rude }, OWNER, f.api);
  assert.equal((await read()).length, 2);
  // A banned member's messages go at once, and a deleted account takes its messages with it.
  f.raw.prepare("UPDATE social_profiles SET status='banned' WHERE id='Alex'").run();
  assert.deepEqual(await read(), [["Dana", "Yes, 5.56 NATO.", true]]);
  f.raw.prepare("DELETE FROM social_profiles WHERE id='Alex'").run();
  assert.equal(
    f.raw.prepare("SELECT count(*) AS n FROM live_show_messages WHERE profile_id='Alex'").get().n,
    0,
  );
});

test("a recording appears only when the owner publishes it, and the longest one is used", async () => {
  const f = await setup();
  const id = await f.started();
  await assert.rejects(
    f.shows.changeShow(id, { action: "publish_recording" }, OWNER, f.api),
    refused("SHOW_NOT_ENDED"),
  );
  await assert.rejects(
    f.shows.changeShow(id, { action: "withdraw" }, OWNER, f.api),
    refused("SHOW_ON_AIR"),
  );
  f.setStatus(id, "stopped");
  assert.deepEqual(await f.shows.showProgramme(f.api), { live: null, schedule: [], past: [] });
  const asset = (name, duration, status = "ready") => ({
    id: name,
    status,
    duration,
    playback_ids: [{ id: `Recording${name}`, policy: "signed" }],
  });
  f.mux.assets = { a: asset("0001", 1800.4), b: asset("0002", 20, "preparing") };
  await assert.rejects(
    f.shows.changeShow(id, { action: "publish_recording" }, OWNER, f.api),
    refused("SHOW_RECORDING_PENDING"),
  );
  f.mux.assets.b.status = "ready";
  await f.shows.changeShow(id, { action: "publish_recording" }, OWNER, f.api);
  const { past } = await f.shows.showProgramme(f.api);
  assert.deepEqual([past[0].id, past[0].durationMs, past[0].productCount], [id, 1_800_400, 2]);
  assert.match(await f.shows.showManifest(id, f.api), /\/Recording0001\.m3u8\?token=/);
  assert.equal((await f.shows.recordedShow(id)).products.length, 2);
  await f.shows.changeShow(id, { action: "withdraw_recording" }, OWNER, f.api);
  assert.equal(await f.shows.recordedShow(id), null);
  await assert.rejects(f.shows.showManifest(id, f.api), refused("SHOW_NOT_FOUND"));
});

test("a show needs its details, a 16:9 picture and products that are in the store", async () => {
  const f = await setup();
  const good = {
    title: "At the bench",
    host: "Dana",
    brand: "POF USA",
    startsAt: LATER(),
    productIds: ["rifle"],
  };
  for (const bad of [
    { title: "" },
    { host: "" },
    { startsAt: "soon" },
    { startsAt: undefined },
    { productIds: ["missing"] },
    { productIds: [7] },
  ])
    await assert.rejects(f.shows.saveShow({ ...good, ...bad }, OWNER), refused("SHOW_INVALID"));
  const { id } = await f.shows.saveShow(good, OWNER);
  assert.deepEqual((await f.shows.showProgramme(f.api)).schedule, [], "a draft isn't announced");
  await assert.rejects(
    f.shows.changeShow(id, { action: "publish" }, OWNER, f.api),
    refused("SHOW_PHOTO_REQUIRED"),
  );
  const png = (width, height) => {
    const bytes = new Uint8Array(40);
    bytes.set([0x89, 0x50, 0x4e, 0x47]);
    new DataView(bytes.buffer).setUint32(16, width);
    new DataView(bytes.buffer).setUint32(20, height);
    return bytes;
  };
  for (const bad of [png(1920, 1280), png(1280, 720), new Uint8Array(40)])
    await assert.rejects(f.shows.saveShowPhoto(id, bad, OWNER), refused("SHOW_PHOTO_INVALID"));
  await f.shows.saveShowPhoto(id, png(2560, 1440), OWNER);
  assert.equal(await f.shows.showPhoto(id), null, "a draft's picture isn't public");
  assert.ok(await f.shows.showPhoto(id, true));
  await f.shows.changeShow(id, { action: "publish" }, OWNER, f.api);
  const [show] = (await f.shows.showProgramme(f.api)).schedule;
  assert.match(
    show.image,
    new RegExp(`^/api/v1/live-shopping/shows/${id}/image\\?v=[a-f0-9]{16}$`),
  );
  await assert.rejects(f.shows.saveShow({ ...good, id, version: 1 }, OWNER), refused("SHOW_STALE"));
  // A show that never started leaves the schedule an hour after its time.
  f.raw
    .prepare("UPDATE live_shows SET starts_at=?")
    .run(new Date(Date.now() - 61 * 60_000).toISOString());
  assert.deepEqual((await f.shows.showProgramme(f.api)).schedule, []);
});

test("a brand's Zin.Zan store reads the brand's own show and no other", async () => {
  const f = await setup();
  const pof = f.raw.prepare("SELECT slug,name FROM channels WHERE slug='pof-usa'").get();
  if (!pof)
    insert(f.raw, "channels", {
      id: "channel_pof",
      organization_id: "org_tngo",
      slug: "pof-usa",
      name: "POF USA",
      channel_type: "manufacturer",
      verification_status: "verified",
      publishing_status: "active",
    });
  const id = await f.started();
  const read = (channel) => f.shows.brandShow(channel, id, f.api);
  await assert.rejects(read("pof-usa"), refused("SHOW_NOT_FOUND"), "nothing arrives yet");

  f.mux.status = "active";
  f.nextCheck();
  const live = await read("pof-usa");
  assert.equal(live.state, "live");
  assert.equal(live.viewerAuthorized, true);
  assert.match(live.manifestUrl, /^https:\/\/stream\.mux\.com\/LivePicture0001\.m3u8\?token=/);
  assert.ok(Math.abs(live.programTimeMs - Date.now()) < 5000);
  await assert.rejects(read("another-brand"), refused("SHOW_NOT_FOUND"));

  f.setStatus(id, "stopped");
  await assert.rejects(read("pof-usa"), refused("SHOW_NOT_FOUND"), "no recording is published");
  f.raw
    .prepare("UPDATE live_shows SET recording_published=1,recording_playback_id='Recording00001'")
    .run();
  const ended = await read("pof-usa");
  assert.deepEqual([ended.state, ended.recordingId], ["ended", "Recording00001"]);
});
