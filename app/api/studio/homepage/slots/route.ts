import { getD1 } from "../../../../../db";
import { requireStudioOwner } from "../../../../../lib/server/studio";
import { readJsonBody, JsonBodyError } from "../../../../../lib/server/json-body";
import { logError } from "../../../../../lib/server/log";
import { localOrHttps, mediaShape } from "../../../../../lib/domain/home-editorial";

const ALLOWED_SLOTS = new Set([
  "hero",
  "intro",
  "product-spotlight",
  "live-broadcast-trailer",
  "live-shopping-explainer",
  "films",
  "stories",
  "flares",
  "channel-academy",
  "channel-brands",
  "channel-creators",
  "channel-social",
  "academy-firearms-101",
  "academy-skills-and-training",
  "academy-sport-shooting",
  "academy-advanced-skills",
  "academy-gunsmith",
  "opportunity-brands",
  "opportunity-creators",
  "opportunity-advertise",
]);

export async function GET(request: Request) {
  try {
    const auth = await requireStudioOwner(request, { sameOrigin: false });
    if (auth.response) return auth.response;
    const { results } = await getD1()
      .withSession("first-primary")
      .prepare(
        "SELECT slot, mux_playback_id AS muxPlaybackId, image, width, height, title, alt, href, published FROM home_media ORDER BY slot",
      )
      .all();
    return Response.json(
      { slots: results ?? [] },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    logError("studio.homepage.slots.list", error, { request, status: 500 });
    return Response.json({ error: "UNAVAILABLE" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireStudioOwner(request, { sameOrigin: true });
    if (auth.response) return auth.response;
    const body = (await readJsonBody(request, 16384)) as Record<string, unknown>;
    const slot = typeof body?.slot === "string" ? body.slot.trim() : "";
    if (!ALLOWED_SLOTS.has(slot)) {
      return Response.json({ error: "INVALID_SLOT" }, { status: 400 });
    }
    const image = typeof body.image === "string" && body.image.trim() ? body.image.trim() : null;
    const muxPlaybackId =
      typeof body.muxPlaybackId === "string" && body.muxPlaybackId.trim()
        ? body.muxPlaybackId.trim()
        : null;
    if (!image && !muxPlaybackId) {
      return Response.json({ error: "MEDIA_REQUIRED" }, { status: 400 });
    }
    if (image && !localOrHttps(image)) {
      return Response.json({ error: "INVALID_IMAGE_URL" }, { status: 400 });
    }
    const width = Number(body.width);
    const height = Number(body.height);
    if (
      !Number.isSafeInteger(width) ||
      !Number.isSafeInteger(height) ||
      width <= 0 ||
      height <= 0 ||
      Math.abs(width / height - mediaShape(slot)) >= 0.002
    ) {
      return Response.json({ error: "INVALID_DIMENSIONS" }, { status: 400 });
    }
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 160) : "";
    const alt = typeof body.alt === "string" ? body.alt.trim().slice(0, 200) : "";
    const href = typeof body.href === "string" ? body.href.trim().slice(0, 300) : "";
    if (href && !localOrHttps(href)) {
      return Response.json({ error: "INVALID_HREF" }, { status: 400 });
    }
    const published = body.published === false ? 0 : 1;

    await getD1()
      .withSession("first-primary")
      .prepare(
        `INSERT INTO home_media(slot, mux_playback_id, image, width, height, title, alt, href, published)
         VALUES(?,?,?,?,?,?,?,?,?)
         ON CONFLICT(slot) DO UPDATE SET
           mux_playback_id = COALESCE(excluded.mux_playback_id, home_media.mux_playback_id),
           image = COALESCE(excluded.image, home_media.image),
           width = excluded.width,
           height = excluded.height,
           title = excluded.title,
           alt = excluded.alt,
           href = excluded.href,
           published = excluded.published`,
      )
      .bind(slot, muxPlaybackId, image, width, height, title, alt, href, published)
      .run();

    return Response.json(
      { saved: true, slot, image, width, height, published },
      { status: 200, headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    if (error instanceof JsonBodyError) {
      return Response.json({ error: error.code }, { status: 400 });
    }
    logError("studio.homepage.slots.save", error, { request, status: 500 });
    return Response.json({ error: "SAVE_FAILED" }, { status: 500 });
  }
}
