import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import {
  showMessageProblem,
  soldInApp,
  type LiveShow,
  type PastShow,
  type ShowMessage,
  type ShowProduct,
  type ShowProgramme,
  type ShowSummary,
} from "../domain/live-shopping";
import { readImageInfo } from "../domain/news-image";
import { sha256Hex } from "./crypto";
import { wroteRow } from "./d1-changes";
import { logError } from "./log";
import { createMuxApi, muxCredentials, type MuxApi } from "./mux-api";
import {
  MUX_LIVE_TOKEN_SECONDS,
  MUX_PLAYBACK_TOKEN_SECONDS,
  muxSignedHlsUrl,
  muxSigningKey,
  signMuxPlaybackToken,
} from "./mux-playback";
import type { NewsPhotoEnv } from "./news-photo";

/** Mux is asked about the camera feed at most this often, however many people are watching. */
const STREAM_CHECK_MS = 10_000;
/** A show that hasn't started stays on the schedule this long past its time. */
const LATE_START_MS = 60 * 60_000;
const PHOTO_MAX_BYTES = 15 * 1024 * 1024;

export class ShowError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
const notFound = () => new ShowError("SHOW_NOT_FOUND", "That show was not found.", 404);

type ShowRow = {
  id: string;
  title: string;
  host: string;
  brand: string;
  startsAt: string;
  imageKey: string | null;
};
const SHOW = `s.id,s.title,s.host,s.brand,s.starts_at AS startsAt,s.image_key AS imageKey`;

const summary = (row: ShowRow): ShowSummary => ({
  id: row.id,
  title: row.title,
  host: row.host,
  brand: row.brand,
  startsAt: row.startsAt,
  image: photoPath(row.id, row.imageKey),
});

/** The picture's fingerprint is in its address, so a new picture is a new address. */
const photoPath = (id: string, key: string | null) =>
  key ? `/api/v1/live-shopping/shows/${encodeURIComponent(id)}/image?v=${key.slice(-21, -5)}` : "";

/** Asks Mux whether the camera feed is arriving. One request claims the check for everyone. */
async function checkStream(
  show: { id: string; inputId: string; active: number; playbackId: string | null },
  api: () => MuxApi,
) {
  const db = getD1();
  const now = Date.now();
  const claimed = await db
    .prepare(
      "UPDATE live_shows SET stream_checked_at=? WHERE id=? AND (stream_checked_at IS NULL OR stream_checked_at<?) RETURNING id",
    )
    .bind(new Date(now).toISOString(), show.id, new Date(now - STREAM_CHECK_MS).toISOString())
    .first();
  if (!claimed) return Boolean(show.active && show.playbackId);
  try {
    const stream = await api().getLiveStream(show.inputId);
    const playbackId = stream.playback_ids?.find((item) => item.policy === "signed")?.id ?? null;
    const active = stream.status === "active" && playbackId !== null;
    if (Number(active) !== show.active || playbackId !== show.playbackId)
      await db
        .prepare("UPDATE live_shows SET stream_active=?,playback_id=? WHERE id=?")
        .bind(Number(active), playbackId, show.id)
        .run();
    return active;
  } catch (error) {
    // The last known answer stands; the next check is ten seconds away.
    logError("live-shopping.stream", error);
    return Boolean(show.active && show.playbackId);
  }
}

/** The show whose camera feed is arriving now. A started show without a picture is not on air. */
async function onAir(api: () => MuxApi) {
  const row = await getD1()
    .prepare(
      `SELECT ${SHOW},s.current_product_id AS currentProductId,s.stream_active AS active,
        s.playback_id AS playbackId,e.provider_input_id AS inputId
       FROM live_shows s JOIN broadcast_events e ON e.id=s.event_id
       WHERE s.status='published' AND e.status='forwarding' AND e.provider_input_id IS NOT NULL
       ORDER BY e.updated_at DESC,s.id LIMIT 1`,
    )
    .first<
      ShowRow & {
        currentProductId: string | null;
        active: number;
        playbackId: string | null;
        inputId: string;
      }
    >();
  return row && (await checkStream(row, api)) ? row : null;
}

export async function showProducts(showId: string): Promise<ShowProduct[]> {
  const rows = await getD1()
    .prepare(
      `SELECT p.id,p.slug,p.title,p.brand,p.subtitle,p.price_minor,p.compare_at_minor,p.currency,
        p.stock,p.requires_ffl,p.image_key,p.image_alt,p.category,p.collection,
        p.requires_adult_signature,p.fulfillment_type
       FROM live_show_products l JOIN shop_products p ON p.id=l.product_id
       WHERE l.show_id=? AND p.status='published' ORDER BY l.position,p.id`,
    )
    .bind(showId)
    .all<{
      id: string;
      slug: string;
      title: string;
      brand: string | null;
      subtitle: string | null;
      price_minor: number;
      compare_at_minor: number | null;
      currency: string;
      stock: number;
      requires_ffl: number;
      image_key: string | null;
      image_alt: string | null;
      category: string | null;
      collection: string | null;
      requires_adult_signature: number;
      fulfillment_type: string;
    }>();
  return (rows.results ?? []).map((row) => ({
    id: row.id,
    name: row.title,
    brand: row.brand ?? "",
    summary: row.subtitle ?? "",
    image: row.image_key ? `/api/shop/images/${encodeURIComponent(row.id)}` : null,
    imageAlt: row.image_alt ?? "",
    priceMinor: row.price_minor,
    ...(row.compare_at_minor && row.compare_at_minor > row.price_minor
      ? { regularPriceMinor: row.compare_at_minor }
      : {}),
    currency: row.currency,
    stock: Math.max(0, row.stock),
    requiresFfl: Boolean(row.requires_ffl),
    inApp: soldInApp({
      requiresFfl: Boolean(row.requires_ffl) || row.fulfillment_type === "ffl",
      adultSignature: Boolean(row.requires_adult_signature),
      words: [row.title, row.subtitle, row.category, row.collection],
    }),
    href: `/shop/${encodeURIComponent(row.slug)}`,
  }));
}

/** The newest messages, oldest first. People who were banned or removed drop out at once. */
async function showMessages(show: { id: string; host: string }): Promise<ShowMessage[]> {
  const rows = await getD1()
    .prepare(
      `SELECT m.id,m.body,m.profile_id AS profileId,p.name FROM live_show_messages m
       LEFT JOIN social_profiles p ON p.id=m.profile_id
       WHERE m.show_id=? AND m.status='active' AND (m.profile_id IS NULL OR p.status='active')
       ORDER BY m.created_at DESC,m.id DESC LIMIT 40`,
    )
    .bind(show.id)
    .all<{ id: string; body: string; profileId: string | null; name: string | null }>();
  return (rows.results ?? []).reverse().map((row) => ({
    id: row.id,
    text: row.body,
    host: row.profileId === null,
    name: row.profileId === null ? show.host : (row.name ?? ""),
  }));
}

const defaultApi = () => createMuxApi(muxCredentials());

/** The show on air with its products and chat, or null. */
export async function liveShow(api = defaultApi): Promise<LiveShow | null> {
  const show = await onAir(api);
  if (!show) return null;
  const [products, messages] = await Promise.all([showProducts(show.id), showMessages(show)]);
  return {
    ...summary(show),
    products,
    currentProductId:
      products.find((product) => product.id === show.currentProductId)?.id ??
      products[0]?.id ??
      null,
    messages,
  };
}

export async function showProgramme(api = defaultApi): Promise<ShowProgramme> {
  const db = getD1();
  const [live, schedule, past] = await Promise.all([
    liveShow(api),
    db
      .prepare(
        `SELECT ${SHOW} FROM live_shows s LEFT JOIN broadcast_events e ON e.id=s.event_id
         WHERE s.status='published' AND s.starts_at>=? AND COALESCE(e.status,'')<>'stopped'
         ORDER BY s.starts_at,s.id LIMIT 12`,
      )
      .bind(new Date(Date.now() - LATE_START_MS).toISOString())
      .all<ShowRow>(),
    db
      .prepare(
        `SELECT ${SHOW},s.recording_duration_ms AS durationMs,
          (SELECT count(*) FROM live_show_products l JOIN shop_products p ON p.id=l.product_id
           WHERE l.show_id=s.id AND p.status='published') AS productCount
         FROM live_shows s WHERE s.status='published' AND s.recording_published=1
         ORDER BY s.starts_at DESC,s.id LIMIT 12`,
      )
      .all<ShowRow & { durationMs: number | null; productCount: number }>(),
  ]);
  return {
    live,
    schedule: (schedule.results ?? []).filter((show) => show.id !== live?.id).map(summary),
    past: (past.results ?? []).map((row): PastShow => ({
      ...summary(row),
      ...(row.durationMs ? { durationMs: row.durationMs } : {}),
      productCount: row.productCount,
    })),
  };
}

/** A past show with a published recording. */
export async function recordedShow(
  id: string,
): Promise<(PastShow & { products: ShowProduct[] }) | null> {
  const row = await getD1()
    .prepare(
      `SELECT ${SHOW},s.recording_duration_ms AS durationMs FROM live_shows s
       WHERE s.id=? AND s.status='published' AND s.recording_published=1`,
    )
    .bind(id)
    .first<ShowRow & { durationMs: number | null }>();
  if (!row) return null;
  const products = await showProducts(id);
  return {
    ...summary(row),
    ...(row.durationMs ? { durationMs: row.durationMs } : {}),
    productCount: products.length,
    products,
  };
}

/** A signed manifest for the show on air or for its published recording. */
export async function showManifest(id: string, api = defaultApi) {
  const key = muxSigningKey();
  if (!key) throw new Error("MUX_PLAYBACK_UNAVAILABLE");
  const live = await onAir(api);
  if (live?.id === id) {
    const row = await getD1()
      .prepare("SELECT playback_id AS playbackId FROM live_shows WHERE id=? AND stream_active=1")
      .bind(id)
      .first<{ playbackId: string }>();
    if (row) return sign(row.playbackId, MUX_LIVE_TOKEN_SECONDS);
  }
  const recording = await getD1()
    .prepare(
      `SELECT recording_playback_id AS playbackId,recording_duration_ms AS durationMs FROM live_shows
       WHERE id=? AND status='published' AND recording_published=1`,
    )
    .bind(id)
    .first<{ playbackId: string; durationMs: number | null }>();
  if (!recording) throw notFound();
  // Long enough to watch it all with a break.
  return sign(
    recording.playbackId,
    Math.max(MUX_PLAYBACK_TOKEN_SECONDS, ((recording.durationMs ?? 0) / 1000) * 2),
  );

  async function sign(playbackId: string, seconds: number) {
    return muxSignedHlsUrl(
      playbackId,
      await signMuxPlaybackToken(
        playbackId,
        key!,
        "v",
        Date.now(),
        undefined,
        seconds,
        undefined,
        MUX_LIVE_TOKEN_SECONDS,
      ),
    );
  }
}

/** A brand's show for the brand's Zin.Zan store, which adds its own product cues to the picture.
 * The show belongs to the TNGO channel that carries the brand's name. */
export async function brandShow(channel: string, id: string, api = defaultApi) {
  const show = await getD1()
    .prepare(
      `SELECT s.recording_published AS recorded,s.recording_playback_id AS recordingId
       FROM live_shows s JOIN channels c ON c.name=s.brand COLLATE NOCASE
       WHERE s.id=? AND s.status='published' AND c.slug=? AND c.channel_type='manufacturer'
         AND c.verification_status='verified' AND c.publishing_status='active'`,
    )
    .bind(id, channel)
    .first<{ recorded: number; recordingId: string | null }>();
  if (!show) throw notFound();
  const answer = { channel, showId: id, viewerAuthorized: true };
  if ((await onAir(api))?.id === id)
    return {
      ...answer,
      state: "live",
      manifestUrl: await showManifest(id, api),
      programTimeMs: Date.now(),
      discontinuitySequence: 0,
    };
  if (!show.recorded || !show.recordingId) throw notFound();
  return { ...answer, state: "ended", recordingId: show.recordingId };
}

/** A viewer's question. Only while the show is on air. */
export async function sendShowMessage(
  showId: string,
  profile: { id: string; name: string },
  input: unknown,
  api = defaultApi,
): Promise<ShowMessage> {
  const text = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  const problem = showMessageProblem(text);
  if (problem) throw new ShowError("SHOW_MESSAGE_INVALID", problem);
  if ((await onAir(api))?.id !== showId)
    throw new ShowError("SHOW_NOT_ON_AIR", "The show has ended, so its chat is closed.", 409);
  const id = crypto.randomUUID();
  await getD1()
    .prepare(
      "INSERT INTO live_show_messages(id,show_id,profile_id,body,created_at) VALUES(?,?,?,?,?)",
    )
    .bind(id, showId, profile.id, text, new Date().toISOString())
    .run();
  return { id, name: profile.name, text, host: false };
}

export async function reportShowMessage(showId: string, messageId: string, profileId: string) {
  const db = getD1();
  const message = await db
    .prepare(
      "SELECT id FROM live_show_messages WHERE id=? AND show_id=? AND status='active' AND profile_id IS NOT NULL",
    )
    .bind(messageId, showId)
    .first();
  if (!message) throw new ShowError("SHOW_MESSAGE_NOT_FOUND", "That message is gone.", 404);
  await db
    .prepare(
      "INSERT INTO live_show_message_reports(message_id,profile_id,created_at) VALUES(?,?,?) ON CONFLICT DO NOTHING",
    )
    .bind(messageId, profileId, new Date().toISOString())
    .run();
}

/* ---- Studio. Every function below is called only after requireStudioOwner. ---- */

const text = (value: unknown, name: string, min: number, max: number) => {
  const cleaned = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  if (cleaned.length < min || cleaned.length > max)
    throw new ShowError("SHOW_INVALID", `${name} needs ${min} to ${max} characters.`);
  return cleaned;
};

function audit(db: ReturnType<typeof getD1>, actor: string, action: string, showId: string) {
  return db
    .prepare(
      "INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at) SELECT ?,'org_tngo',?,?,'live_show',?,?,'{}',? WHERE changes()>=1",
    )
    .bind(
      `audit_${crypto.randomUUID()}`,
      actor,
      `live_show.${action}`,
      showId,
      crypto.randomUUID(),
      new Date().toISOString(),
    );
}

export async function studioShows(api = defaultApi) {
  const db = getD1();
  // Brings the camera's state up to date, so the desk says whether its picture is arriving.
  await onAir(api);
  const [shows, products, messages, catalogue, brands] = await Promise.all([
    db
      .prepare(
        `SELECT ${SHOW},s.status,s.version,s.event_id AS eventId,s.current_product_id AS currentProductId,
          s.stream_active AS streamActive,s.recording_published AS recordingPublished,
          e.status AS eventStatus,e.version AS eventVersion
         FROM live_shows s LEFT JOIN broadcast_events e ON e.id=s.event_id
         ORDER BY s.starts_at DESC,s.id LIMIT 50`,
      )
      .all<
        ShowRow & {
          status: "draft" | "published";
          version: number;
          eventId: string | null;
          currentProductId: string | null;
          streamActive: number;
          recordingPublished: number;
          eventStatus: string | null;
          eventVersion: number | null;
        }
      >(),
    db
      .prepare(
        "SELECT show_id AS showId,product_id AS productId FROM live_show_products ORDER BY show_id,position",
      )
      .all<{ showId: string; productId: string }>(),
    // The chat of the show that is running, with what viewers reported first.
    db
      .prepare(
        `SELECT m.id,m.show_id AS showId,m.body AS text,m.profile_id IS NULL AS host,
          COALESCE(p.name,s.host) AS name,
          (SELECT count(*) FROM live_show_message_reports r WHERE r.message_id=m.id) AS reports
         FROM live_show_messages m JOIN live_shows s ON s.id=m.show_id
         JOIN broadcast_events e ON e.id=s.event_id AND e.status='forwarding'
         LEFT JOIN social_profiles p ON p.id=m.profile_id
         WHERE m.status='active' ORDER BY m.created_at DESC,m.id DESC LIMIT 60`,
      )
      .all<{
        id: string;
        showId: string;
        text: string;
        host: number;
        name: string;
        reports: number;
      }>(),
    db
      .prepare(
        `SELECT id,title,brand,price_minor AS priceMinor,currency,stock FROM shop_products
         WHERE status='published' ORDER BY title,id LIMIT 200`,
      )
      .all<{
        id: string;
        title: string;
        brand: string | null;
        priceMinor: number;
        currency: string;
        stock: number;
      }>(),
    db
      .prepare(
        `SELECT name FROM channels WHERE channel_type='manufacturer' AND verification_status='verified'
         AND publishing_status='active' ORDER BY name LIMIT 200`,
      )
      .all<{ name: string }>(),
  ]);
  return {
    shows: (shows.results ?? []).map(({ imageKey, ...show }) => ({
      ...show,
      image: photoPath(show.id, imageKey),
      productIds: (products.results ?? [])
        .filter((row) => row.showId === show.id)
        .map((row) => row.productId),
      messages: (messages.results ?? []).filter((row) => row.showId === show.id),
    })),
    catalogue: catalogue.results ?? [],
    brands: (brands.results ?? []).map((brand) => brand.name),
  };
}

export async function saveShow(input: Record<string, unknown>, actor: string) {
  const title = text(input.title, "The title", 4, 80);
  const host = text(input.host, "The host", 2, 60);
  const brand = text(input.brand, "The brand", 2, 60);
  const starts = new Date(typeof input.startsAt === "string" ? input.startsAt : Number.NaN);
  if (Number.isNaN(starts.getTime()))
    throw new ShowError("SHOW_INVALID", "Choose the show's date and time.");
  const productIds = Array.isArray(input.productIds) ? [...new Set(input.productIds)] : [];
  if (productIds.length > 24 || productIds.some((id) => typeof id !== "string"))
    throw new ShowError("SHOW_INVALID", "Choose up to 24 products.");
  const db = getD1();
  const now = new Date().toISOString();
  const id = typeof input.id === "string" ? input.id : crypto.randomUUID();
  if (productIds.length) {
    const known = await db
      .prepare(
        `SELECT count(*) AS n FROM shop_products WHERE status='published' AND id IN (${productIds.map(() => "?").join(",")})`,
      )
      .bind(...productIds)
      .first<{ n: number }>();
    if (known?.n !== productIds.length)
      throw new ShowError("SHOW_INVALID", "Every product must be published in the store first.");
  }
  if (typeof input.id === "string") {
    const saved = await db.batch([
      db
        .prepare(
          `UPDATE live_shows SET title=?,host=?,brand=?,starts_at=?,version=version+1,updated_by=?,updated_at=?
           WHERE id=? AND version=?`,
        )
        .bind(title, host, brand, starts.toISOString(), actor, now, id, Number(input.version)),
      audit(db, actor, "save", id),
    ]);
    if (!wroteRow(saved[0]))
      throw new ShowError("SHOW_STALE", "This show changed. Reload before saving.", 409);
  } else
    await db.batch([
      db
        .prepare(
          `INSERT INTO live_shows(id,title,host,brand,starts_at,created_by,updated_by,created_at,updated_at)
           VALUES(?,?,?,?,?,?,?,?,?)`,
        )
        .bind(id, title, host, brand, starts.toISOString(), actor, actor, now, now),
      audit(db, actor, "create", id),
    ]);
  await db.batch([
    db.prepare("DELETE FROM live_show_products WHERE show_id=?").bind(id),
    ...productIds.map((productId, position) =>
      db
        .prepare("INSERT INTO live_show_products(show_id,product_id,position) VALUES(?,?,?)")
        .bind(id, productId, position),
    ),
  ]);
  return { id };
}

/** Stores a show's 16:9 picture. It is shown whole, so any other shape is refused. */
export async function saveShowPhoto(id: string, bytes: Uint8Array<ArrayBuffer>, actor: string) {
  const info = readImageInfo(bytes);
  if (!info)
    throw new ShowError("SHOW_PHOTO_INVALID", "The picture must be a JPG, PNG or WebP image.");
  if (bytes.byteLength > PHOTO_MAX_BYTES)
    throw new ShowError("SHOW_PHOTO_INVALID", "Keep the picture under 15 MB.");
  if (info.width < 1920 || Math.abs(info.width / info.height - 16 / 9) > 0.01)
    throw new ShowError(
      "SHOW_PHOTO_INVALID",
      `The picture is ${info.width}×${info.height}. Use 1920×1080 or larger, in the same shape.`,
    );
  const storage = env as unknown as NewsPhotoEnv;
  const rendered = (
    await storage.IMAGES.input(new Blob([bytes]).stream())
      .transform({ width: 1920, height: 1080, fit: "scale-down" })
      .output({ format: "image/webp", quality: 85 })
  ).response();
  if (!rendered.ok) throw new Error("SHOW_PHOTO_FAILED");
  const picture = new Uint8Array(await rendered.arrayBuffer());
  const key = `live-shows/${id}/${(await sha256Hex(picture.buffer)).slice(0, 32)}.webp`;
  await storage.BUCKET.put(key, picture, { httpMetadata: { contentType: "image/webp" } });
  const db = getD1();
  const saved = await db.batch([
    db
      .prepare(
        "UPDATE live_shows SET image_key=?,version=version+1,updated_by=?,updated_at=? WHERE id=?",
      )
      .bind(key, actor, new Date().toISOString(), id),
    audit(db, actor, "photo", id),
  ]);
  if (!wroteRow(saved[0])) throw notFound();
}

/** A picture is public only once its show is; Studio sees it before that. */
export async function showPhoto(id: string, studio = false) {
  const row = await getD1()
    .prepare(
      `SELECT image_key AS imageKey FROM live_shows WHERE id=? ${studio ? "" : "AND status='published'"}`,
    )
    .bind(id)
    .first<{ imageKey: string | null }>();
  return row?.imageKey ? env.BUCKET.get(row.imageKey) : null;
}

export async function changeShow(
  id: string,
  input: Record<string, unknown>,
  actor: string,
  api = defaultApi,
) {
  const db = getD1();
  const show = await db
    .prepare(
      `SELECT s.status,s.image_key AS imageKey,s.event_id AS eventId,s.recording_playback_id AS recordingId,
        e.status AS eventStatus,e.provider_input_id AS inputId
       FROM live_shows s LEFT JOIN broadcast_events e ON e.id=s.event_id WHERE s.id=?`,
    )
    .bind(id)
    .first<{
      status: string;
      imageKey: string | null;
      eventId: string | null;
      recordingId: string | null;
      eventStatus: string | null;
      inputId: string | null;
    }>();
  if (!show) throw notFound();
  const now = new Date().toISOString();
  const change = async (action: string, set: string, values: unknown[], where = "1") => {
    const result = await db.batch([
      db
        .prepare(
          `UPDATE live_shows SET ${set},version=version+1,updated_by=?,updated_at=? WHERE id=? AND ${where}`,
        )
        .bind(...values, actor, now, id),
      audit(db, actor, action, id),
    ]);
    if (!wroteRow(result[0]))
      throw new ShowError("SHOW_STALE", "This show changed. Reload and try again.", 409);
  };

  switch (input.action) {
    case "publish":
      if (!show.imageKey)
        throw new ShowError("SHOW_PHOTO_REQUIRED", "Add the show's picture before publishing it.");
      return change("publish", "status='published'", []);
    case "withdraw":
      if (show.eventStatus === "forwarding")
        throw new ShowError("SHOW_ON_AIR", "End the show before taking it off the page.", 409);
      return change("withdraw", "status='draft'", []);
    case "attach_camera": {
      const event = await db
        .prepare(
          "SELECT id FROM broadcast_events WHERE id=? AND source_type='live_encoder' AND status<>'stopped'",
        )
        .bind(String(input.eventId))
        .first();
      if (!event) throw new ShowError("SHOW_CAMERA_INVALID", "That camera feed can't be used.");
      return change(
        "attach_camera",
        "event_id=?,playback_id=NULL,stream_active=0,stream_checked_at=NULL",
        [String(input.eventId)],
        "event_id IS NULL",
      );
    }
    case "show_product": {
      const productId = String(input.productId);
      const listed = await db
        .prepare("SELECT 1 AS found FROM live_show_products WHERE show_id=? AND product_id=?")
        .bind(id, productId)
        .first();
      if (!listed) throw new ShowError("SHOW_PRODUCT_INVALID", "That product isn't in this show.");
      return change("show_product", "current_product_id=?", [productId]);
    }
    case "reply": {
      const body = text(input.text, "The reply", 1, 280);
      if (show.eventStatus !== "forwarding")
        throw new ShowError("SHOW_NOT_ON_AIR", "The chat opens when the show starts.", 409);
      await db.batch([
        db
          .prepare(
            "INSERT INTO live_show_messages(id,show_id,profile_id,body,created_at) VALUES(?,?,NULL,?,?)",
          )
          .bind(crypto.randomUUID(), id, body, now),
        audit(db, actor, "reply", id),
      ]);
      return;
    }
    case "remove_message": {
      const result = await db.batch([
        db
          .prepare(
            "UPDATE live_show_messages SET status='removed',body='' WHERE id=? AND show_id=? AND status='active'",
          )
          .bind(String(input.messageId), id),
        audit(db, actor, "remove_message", id),
      ]);
      if (!wroteRow(result[0]))
        throw new ShowError("SHOW_MESSAGE_NOT_FOUND", "That message is gone.", 404);
      return;
    }
    case "publish_recording": {
      if (show.eventStatus !== "stopped" || !show.inputId)
        throw new ShowError("SHOW_NOT_ENDED", "End the show first.", 409);
      const client = api();
      const ids = (await client.getLiveStream(show.inputId)).recent_asset_ids ?? [];
      const assets = await Promise.all(ids.map((assetId) => client.getAsset(assetId)));
      // A camera that dropped out for long leaves two recordings; the longest one is the show.
      const [asset] = assets.toSorted((a, b) => (b.duration ?? 0) - (a.duration ?? 0));
      const playbackId = asset?.playback_ids?.find((item) => item.policy === "signed")?.id;
      if (!playbackId || assets.some((item) => item.status === "preparing"))
        throw new ShowError(
          "SHOW_RECORDING_PENDING",
          "The recording isn't ready yet. Try again in a few minutes.",
          409,
        );
      return change(
        "publish_recording",
        "recording_playback_id=?,recording_duration_ms=?,recording_published=1",
        [playbackId, asset.duration ? Math.max(1, Math.round(asset.duration * 1000)) : null],
      );
    }
    case "withdraw_recording":
      return change("withdraw_recording", "recording_published=0", []);
    default:
      throw new ShowError("SHOW_ACTION_INVALID", "Choose what to do with the show.");
  }
}
