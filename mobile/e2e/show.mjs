// Live Shopping for the journeys: one show on air (members' run only), one announced and one past,
// each with the checked-in film as its picture, a rifle, a scope and a cap from the test store.
import { readFile } from "node:fs/promises";

export const SHOW_ID = "journey-show";
const photos = {
  "live-shows/journey/0123456789abcdef.webp": "homepage/product-spotlight.webp",
  "live-shows/next/0123456789abcdef.webp": "homepage/channel-brands-poster.webp",
  "live-shows/past/0123456789abcdef.webp": "homepage/films-poster.webp",
  "shop/journey-rifle.webp": "shop-journey/rifle.webp",
  "shop/journey-scope.webp": "shop-journey/scope.webp",
};

export function seedShows(db, { onAir }) {
  const now = new Date().toISOString();
  const product = db.prepare(
    `INSERT INTO shop_products(id,slug,title,brand,subtitle,category,price_minor,compare_at_minor,currency,stock,status,requires_ffl,image_key)
     VALUES(?,?,?,?,?,?,?,?,'USD',?,'published',?,?)`,
  );
  product.run(
    "journey-rifle",
    "journey-rifle",
    "Journey rifle",
    "Journey Arms",
    "5.56 NATO piston rifle with a 16.5 in barrel.",
    "firearms",
    209500,
    null,
    6,
    1,
    "shop/journey-rifle.webp",
  );
  product.run(
    "journey-scope",
    "journey-scope",
    "Journey scope",
    "Journey Optics",
    "5-25x56 with a first focal plane reticle.",
    "optics",
    129900,
    149900,
    4,
    0,
    "shop/journey-scope.webp",
  );
  product.run(
    "journey-cap",
    "journey-cap",
    "Journey cap",
    "TNGO",
    "Made in the USA.",
    "apparel",
    2500,
    null,
    0,
    0,
    null,
  );
  const show = db.prepare(
    `INSERT INTO live_shows(id,title,host,brand,starts_at,image_key,status,event_id,playback_id,stream_active,stream_checked_at,recording_playback_id,recording_duration_ms,recording_published,created_by,updated_by,created_at,updated_at)
     VALUES(?,?,?,?,?,?,'published',?,?,?,'2099-01-01T00:00:00.000Z',?,?,?,'fixture','fixture',?,?)`,
  );
  const products = db.prepare("INSERT INTO live_show_products VALUES(?,?,?)");
  if (onAir) {
    db.exec(
      "INSERT OR IGNORE INTO channels(id,organization_id,slug,name,channel_type) VALUES('channel_tngo_originals','org_tngo','tngo-originals','TNGO Originals','platform')",
    );
    db.prepare(
      `INSERT INTO broadcast_events(id,organization_id,channel_id,title,source_type,content_policy,status,provider_input_id,create_idempotency_key,create_request_sha256,created_by,updated_by,created_at,updated_at)
       VALUES('journey-event','org_tngo','channel_tngo_originals','Journey show','live_encoder','firearm_handling','forwarding','input','journey',?,'fixture','fixture',?,?)`,
    ).run("0".repeat(64), now, now);
    show.run(
      SHOW_ID,
      "Journey show at the bench",
      "Dana",
      "Journey Arms",
      now,
      "live-shows/journey/0123456789abcdef.webp",
      "journey-event",
      "CheckerFilm01",
      1,
      null,
      null,
      0,
      now,
      now,
    );
    ["journey-scope", "journey-rifle", "journey-cap"].forEach((id, at) =>
      products.run(SHOW_ID, id, at),
    );
    db.prepare("UPDATE live_shows SET current_product_id='journey-scope' WHERE id=?").run(SHOW_ID);
    db.prepare(
      "INSERT INTO live_show_messages(id,show_id,profile_id,body,created_at) VALUES('hello',?,NULL,'Welcome. Ask me anything about the scope.',?)",
    ).run(SHOW_ID, now);
  }
  const next = new Date(Date.now() + 3 * 86_400_000).toISOString();
  show.run(
    "journey-next",
    "Journey optics evening",
    "Dana",
    "Journey Optics",
    next,
    "live-shows/next/0123456789abcdef.webp",
    null,
    null,
    0,
    null,
    null,
    0,
    now,
    now,
  );
  show.run(
    "journey-past",
    "Journey range morning",
    "Dana",
    "Journey Arms",
    "2026-12-01T15:00:00.000Z",
    "live-shows/past/0123456789abcdef.webp",
    null,
    null,
    0,
    "CheckerFilm01",
    10_000,
    1,
    now,
    now,
  );
  ["journey-scope", "journey-rifle"].forEach((id, at) => products.run("journey-past", id, at));
}

export async function storeShowPhotos(worker) {
  for (const [key, file] of Object.entries(photos))
    await worker.localMedia.put(
      key,
      await readFile(new URL(`../../public/${file}`, import.meta.url)),
      {
        httpMetadata: { contentType: "image/webp" },
      },
    );
}
