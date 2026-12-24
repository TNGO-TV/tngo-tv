import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { readImageInfo } from "../domain/news-image";
import {
  HOTSPOT_IMAGE_MAX_BYTES,
  HOTSPOT_MAX_PINS,
  validateHotspotPin,
  validateHotspotScene,
  type HotspotPlacement,
  type HotspotPublicPlacement,
  type HotspotStatus,
  type PublicHotspotPin,
  type PublicHotspotScene,
  type StudioHotspotCatalogProduct,
  type StudioHotspotDesk,
  type StudioHotspotPin,
  type StudioHotspotScene,
  type ValidatedHotspotPin,
} from "../domain/shop-hotspots";
import { BrandStudioInputError } from "./brand-studio";
import { sha256Hex } from "./crypto";
import { wroteRow } from "./d1-changes";
import { logError } from "./log";
import { apiError } from "./request";

export class HotspotError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

type SceneRow = {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  imageKey: string | null;
  imageAlt: string;
  placement: HotspotPlacement;
  status: HotspotStatus;
  sortOrder: number;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
};

type PinRow = {
  id: string;
  sceneId: string;
  productId: string;
  xPct: number;
  yPct: number;
  label: string;
  sortOrder: number;
  createdAt: string;
};

type PublicPinJoinRow = {
  pinId: string;
  sceneId: string;
  productId: string;
  xPct: number;
  yPct: number;
  label: string;
  sortOrder: number;
  productSlug: string;
  productTitle: string;
  brand: string | null;
  priceMinor: number;
  compareAtMinor: number | null;
  currency: string;
  stock: number;
  requiresFfl: number;
  productImageKey: string | null;
};

type CatalogProductRow = {
  id: string;
  slug: string;
  title: string;
  brand: string | null;
  priceMinor: number;
  compareAtMinor: number | null;
  currency: string;
  stock: number;
  requiresFfl: number;
  imageKey: string | null;
};

const SCENE_SELECT = `
  id,
  slug,
  title,
  subtitle,
  image_key AS imageKey,
  image_alt AS imageAlt,
  placement,
  status,
  sort_order AS sortOrder,
  created_by AS createdBy,
  updated_by AS updatedBy,
  created_at AS createdAt,
  updated_at AS updatedAt
`;

function imageVersion(imageKey: string): string {
  const segment = imageKey.split("/").pop() ?? "";
  return segment.replace(/\.[^.]+$/, "").slice(0, 16);
}

function publicImagePath(sceneId: string, imageKey: string | null): string {
  if (!imageKey) return "";
  const v = imageVersion(imageKey);
  return `/api/v1/shop-hotspots/${encodeURIComponent(sceneId)}/image${v ? `?v=${encodeURIComponent(v)}` : ""}`;
}

function studioImagePath(sceneId: string, imageKey: string | null): string | null {
  if (!imageKey) return null;
  const v = imageVersion(imageKey);
  return `/api/studio/hotspots/${encodeURIComponent(sceneId)}/image${v ? `?v=${encodeURIComponent(v)}` : ""}`;
}

function extensionForMime(mime: "image/jpeg" | "image/png" | "image/webp"): string {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "jpg";
}

function contentTypeFromKey(key: string): string {
  if (key.endsWith(".png")) return "image/png";
  if (key.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

function mapStudioScene(row: SceneRow, pins: StudioHotspotPin[]): StudioHotspotScene {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle,
    imageKey: row.imageKey,
    image: studioImagePath(row.id, row.imageKey),
    imageAlt: row.imageAlt,
    placement: row.placement,
    status: row.status,
    sortOrder: row.sortOrder,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    pins,
  };
}

function validatePinList(rawPins: unknown): ValidatedHotspotPin[] {
  if (!Array.isArray(rawPins)) {
    throw new HotspotError("HOTSPOT_PINS_INVALID", "Pins must be provided as a list.");
  }
  if (rawPins.length > HOTSPOT_MAX_PINS) {
    throw new HotspotError(
      "HOTSPOT_PINS_LIMIT",
      `Place up to ${HOTSPOT_MAX_PINS} pins on a single build scene.`,
    );
  }
  const validated: ValidatedHotspotPin[] = [];
  for (let i = 0; i < rawPins.length; i += 1) {
    const result = validateHotspotPin(rawPins[i], i);
    if (!result.ok) throw new HotspotError("HOTSPOT_PIN_INVALID", result.error);
    validated.push(result.pin);
  }
  return validated;
}

async function ensureProductsExist(db: D1Database, pins: ValidatedHotspotPin[]) {
  const uniqueIds = [...new Set(pins.map((pin) => pin.productId))];
  if (uniqueIds.length === 0) return;
  const placeholders = uniqueIds.map(() => "?").join(",");
  const row = await db
    .prepare(`SELECT COUNT(*) AS found FROM shop_products WHERE id IN (${placeholders})`)
    .bind(...uniqueIds)
    .first<{ found: number }>();
  if (Number(row?.found ?? 0) !== uniqueIds.length) {
    throw new HotspotError(
      "HOTSPOT_PRODUCT_INVALID",
      "Every pin must link to an existing store product.",
    );
  }
}

async function resolveUniqueSlug(
  db: D1Database,
  desiredSlug: string,
  explicit: boolean,
  excludeSceneId?: string,
): Promise<string> {
  const conflict = async (candidate: string) => {
    const row = excludeSceneId
      ? await db
          .prepare("SELECT id FROM shop_hotspot_scenes WHERE slug = ? AND id <> ? LIMIT 1")
          .bind(candidate, excludeSceneId)
          .first<{ id: string }>()
      : await db
          .prepare("SELECT id FROM shop_hotspot_scenes WHERE slug = ? LIMIT 1")
          .bind(candidate)
          .first<{ id: string }>();
    return Boolean(row);
  };

  if (!(await conflict(desiredSlug))) return desiredSlug;
  if (explicit) {
    throw new HotspotError(
      "HOTSPOT_SLUG_TAKEN",
      "Another build scene already uses that slug.",
      409,
    );
  }
  const suffix = crypto.randomUUID().slice(0, 6);
  const base = desiredSlug.slice(0, 72);
  return `${base}-${suffix}`;
}

async function loadStudioScene(
  db: D1Database,
  sceneId: string,
): Promise<StudioHotspotScene | null> {
  const [scene, pins] = await Promise.all([
    db
      .prepare(`SELECT ${SCENE_SELECT} FROM shop_hotspot_scenes WHERE id = ? LIMIT 1`)
      .bind(sceneId)
      .first<SceneRow>(),
    db
      .prepare(
        `SELECT
          id,
          scene_id AS sceneId,
          product_id AS productId,
          x_pct AS xPct,
          y_pct AS yPct,
          label,
          sort_order AS sortOrder,
          created_at AS createdAt
         FROM shop_hotspot_pins
         WHERE scene_id = ?
         ORDER BY sort_order ASC, created_at ASC, id ASC`,
      )
      .bind(sceneId)
      .all<PinRow>(),
  ]);
  if (!scene) return null;
  return mapStudioScene(scene, pins.results ?? []);
}

/** Public published scenes with live published store product pins. */
export async function listPublishedHotspotScenes(
  placement?: HotspotPublicPlacement,
): Promise<PublicHotspotScene[]> {
  const db = getD1();
  const scenesResult = placement
    ? await db
        .prepare(
          `SELECT ${SCENE_SELECT}
           FROM shop_hotspot_scenes
           WHERE status = 'published'
             AND image_key IS NOT NULL
             AND image_key <> ''
             AND placement IN (?, 'both')
           ORDER BY sort_order ASC, created_at DESC`,
        )
        .bind(placement)
        .all<SceneRow>()
    : await db
        .prepare(
          `SELECT ${SCENE_SELECT}
           FROM shop_hotspot_scenes
           WHERE status = 'published'
             AND image_key IS NOT NULL
             AND image_key <> ''
           ORDER BY sort_order ASC, created_at DESC`,
        )
        .all<SceneRow>();

  const scenes = scenesResult.results ?? [];
  if (scenes.length === 0) return [];

  const sceneIds = scenes.map((scene) => scene.id);
  const placeholders = sceneIds.map(() => "?").join(",");
  const pinsResult = await db
    .prepare(
      `SELECT
        pin.id AS pinId,
        pin.scene_id AS sceneId,
        pin.product_id AS productId,
        pin.x_pct AS xPct,
        pin.y_pct AS yPct,
        pin.label AS label,
        pin.sort_order AS sortOrder,
        p.slug AS productSlug,
        p.title AS productTitle,
        p.brand AS brand,
        p.price_minor AS priceMinor,
        p.compare_at_minor AS compareAtMinor,
        p.currency AS currency,
        p.stock AS stock,
        p.requires_ffl AS requiresFfl,
        p.image_key AS productImageKey
       FROM shop_hotspot_pins pin
       JOIN shop_products p ON p.id = pin.product_id
       WHERE pin.scene_id IN (${placeholders})
         AND p.status = 'published'
       ORDER BY pin.sort_order ASC, pin.created_at ASC, pin.id ASC`,
    )
    .bind(...sceneIds)
    .all<PublicPinJoinRow>();

  const pinsByScene = new Map<string, PublicHotspotPin[]>();
  for (const row of pinsResult.results ?? []) {
    const compareAtMinor =
      row.compareAtMinor !== null && row.compareAtMinor > row.priceMinor
        ? row.compareAtMinor
        : null;
    const list = pinsByScene.get(row.sceneId) ?? [];
    list.push({
      id: row.pinId,
      productId: row.productId,
      xPct: row.xPct,
      yPct: row.yPct,
      label: row.label,
      sortOrder: row.sortOrder,
      product: {
        id: row.productId,
        slug: row.productSlug,
        title: row.productTitle,
        brand: row.brand ?? "",
        priceMinor: row.priceMinor,
        compareAtMinor,
        currency: row.currency,
        stock: Math.max(0, row.stock),
        requiresFfl: Boolean(row.requiresFfl),
        image: row.productImageKey ? `/api/shop/images/${encodeURIComponent(row.productId)}` : null,
        href: `/shop/${encodeURIComponent(row.productSlug)}`,
      },
    });
    pinsByScene.set(row.sceneId, list);
  }

  const output: PublicHotspotScene[] = [];
  for (const scene of scenes) {
    const pins = pinsByScene.get(scene.id) ?? [];
    if (!scene.imageKey || pins.length === 0) continue;
    output.push({
      id: scene.id,
      slug: scene.slug,
      title: scene.title,
      subtitle: scene.subtitle,
      image: publicImagePath(scene.id, scene.imageKey),
      imageAlt: scene.imageAlt || scene.title,
      placement: scene.placement,
      sortOrder: scene.sortOrder,
      pins,
    });
  }
  return output;
}

/** Studio desk view: all scenes with their pins plus published store products for pinning. */
export async function listStudioHotspotDesk(): Promise<StudioHotspotDesk> {
  const db = getD1();
  const [scenesResult, pinsResult, catalogueResult] = await Promise.all([
    db
      .prepare(
        `SELECT ${SCENE_SELECT}
         FROM shop_hotspot_scenes
         ORDER BY sort_order ASC, created_at DESC`,
      )
      .all<SceneRow>(),
    db
      .prepare(
        `SELECT
          id,
          scene_id AS sceneId,
          product_id AS productId,
          x_pct AS xPct,
          y_pct AS yPct,
          label,
          sort_order AS sortOrder,
          created_at AS createdAt
         FROM shop_hotspot_pins
         ORDER BY sort_order ASC, created_at ASC, id ASC`,
      )
      .all<PinRow>(),
    db
      .prepare(
        `SELECT
          id,
          slug,
          title,
          brand,
          price_minor AS priceMinor,
          compare_at_minor AS compareAtMinor,
          currency,
          stock,
          requires_ffl AS requiresFfl,
          image_key AS imageKey
         FROM shop_products
         WHERE status = 'published'
         ORDER BY title ASC, id ASC
         LIMIT 500`,
      )
      .all<CatalogProductRow>(),
  ]);

  const pinsByScene = new Map<string, StudioHotspotPin[]>();
  for (const pin of pinsResult.results ?? []) {
    const list = pinsByScene.get(pin.sceneId) ?? [];
    list.push(pin);
    pinsByScene.set(pin.sceneId, list);
  }

  const scenes = (scenesResult.results ?? []).map((scene) =>
    mapStudioScene(scene, pinsByScene.get(scene.id) ?? []),
  );

  const catalogue: StudioHotspotCatalogProduct[] = (catalogueResult.results ?? []).map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    brand: row.brand ?? "",
    priceMinor: row.priceMinor,
    compareAtMinor:
      row.compareAtMinor !== null && row.compareAtMinor > row.priceMinor
        ? row.compareAtMinor
        : null,
    currency: row.currency,
    stock: Math.max(0, row.stock),
    requiresFfl: Boolean(row.requiresFfl),
    image: row.imageKey ? `/api/shop/images/${encodeURIComponent(row.id)}` : null,
  }));

  return { scenes, catalogue };
}

/** Creates a new hotspot scene (and optional initial pins). */
export async function createHotspotScene(
  input: Record<string, unknown>,
  actor: string,
): Promise<StudioHotspotScene> {
  const checked = validateHotspotScene(input);
  if (!checked.ok) throw new HotspotError("HOTSPOT_INVALID", checked.error);

  const pins = input.pins !== undefined ? validatePinList(input.pins) : [];
  const db = getD1();
  await ensureProductsExist(db, pins);

  const explicitSlug = typeof input.slug === "string" && input.slug.trim().length > 0;
  const slug = await resolveUniqueSlug(db, checked.scene.slug, explicitSlug);
  const id = `hotspot_${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO shop_hotspot_scenes
          (id, slug, title, subtitle, image_key, image_alt, placement, status, sort_order, created_by, updated_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        slug,
        checked.scene.title,
        checked.scene.subtitle,
        checked.scene.imageAlt,
        checked.scene.placement,
        checked.scene.status,
        checked.scene.sortOrder,
        actor,
        actor,
        now,
        now,
      ),
  ];

  for (let i = 0; i < pins.length; i += 1) {
    const pin = pins[i];
    statements.push(
      db
        .prepare(
          `INSERT INTO shop_hotspot_pins
            (id, scene_id, product_id, x_pct, y_pct, label, sort_order, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          `pin_${crypto.randomUUID()}`,
          id,
          pin.productId,
          pin.xPct,
          pin.yPct,
          pin.label,
          pin.sortOrder ?? i,
          now,
        ),
    );
  }

  await db.batch(statements);
  const created = await loadStudioScene(db, id);
  if (!created)
    throw new HotspotError("HOTSPOT_NOT_FOUND", "Build scene could not be loaded.", 500);
  return created;
}

/** Updates scene metadata and atomically replaces pins when `pins` is provided. */
export async function updateHotspotScene(
  sceneId: string,
  input: Record<string, unknown>,
  actor: string,
): Promise<StudioHotspotScene> {
  const db = getD1();
  const existing = await db
    .prepare(`SELECT ${SCENE_SELECT} FROM shop_hotspot_scenes WHERE id = ? LIMIT 1`)
    .bind(sceneId)
    .first<SceneRow>();
  if (!existing) throw new HotspotError("HOTSPOT_NOT_FOUND", "Build scene not found.", 404);

  const checked = validateHotspotScene(input, { partial: true });
  if (!checked.ok) throw new HotspotError("HOTSPOT_INVALID", checked.error);

  const replacingPins = input.pins !== undefined;
  const pins = replacingPins ? validatePinList(input.pins) : null;
  if (pins) await ensureProductsExist(db, pins);

  const nextSlug =
    checked.scene.slug !== undefined && checked.scene.slug !== existing.slug
      ? await resolveUniqueSlug(db, checked.scene.slug, true, sceneId)
      : existing.slug;

  const now = new Date().toISOString();
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE shop_hotspot_scenes
         SET slug = ?,
             title = ?,
             subtitle = ?,
             image_alt = ?,
             placement = ?,
             status = ?,
             sort_order = ?,
             updated_by = ?,
             updated_at = ?
         WHERE id = ?`,
      )
      .bind(
        nextSlug,
        checked.scene.title ?? existing.title,
        checked.scene.subtitle ?? existing.subtitle,
        checked.scene.imageAlt ?? existing.imageAlt,
        checked.scene.placement ?? existing.placement,
        checked.scene.status ?? existing.status,
        checked.scene.sortOrder ?? existing.sortOrder,
        actor,
        now,
        sceneId,
      ),
  ];

  if (pins) {
    statements.push(db.prepare("DELETE FROM shop_hotspot_pins WHERE scene_id = ?").bind(sceneId));
    for (let i = 0; i < pins.length; i += 1) {
      const pin = pins[i];
      statements.push(
        db
          .prepare(
            `INSERT INTO shop_hotspot_pins
              (id, scene_id, product_id, x_pct, y_pct, label, sort_order, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            `pin_${crypto.randomUUID()}`,
            sceneId,
            pin.productId,
            pin.xPct,
            pin.yPct,
            pin.label,
            i,
            now,
          ),
      );
    }
  }

  const results = await db.batch(statements);
  if (!wroteRow(results[0])) {
    throw new HotspotError("HOTSPOT_NOT_FOUND", "Build scene not found.", 404);
  }

  const updated = await loadStudioScene(db, sceneId);
  if (!updated) throw new HotspotError("HOTSPOT_NOT_FOUND", "Build scene not found.", 404);
  return updated;
}

/** Deletes a scene (cascading its pins) and cleans up its R2 image if present. */
export async function deleteHotspotScene(sceneId: string): Promise<{ deleted: true; id: string }> {
  const db = getD1();
  const existing = await db
    .prepare("SELECT image_key AS imageKey FROM shop_hotspot_scenes WHERE id = ? LIMIT 1")
    .bind(sceneId)
    .first<{ imageKey: string | null }>();
  if (!existing) throw new HotspotError("HOTSPOT_NOT_FOUND", "Build scene not found.", 404);

  const result = await db
    .prepare("DELETE FROM shop_hotspot_scenes WHERE id = ?")
    .bind(sceneId)
    .run();
  if (!wroteRow(result)) {
    throw new HotspotError("HOTSPOT_NOT_FOUND", "Build scene not found.", 404);
  }

  if (existing.imageKey) {
    await env.BUCKET.delete(existing.imageKey).catch(() => {});
  }
  return { deleted: true, id: sceneId };
}

/** Validates image magic bytes (JPEG/PNG/WebP up to 8 MB) and stores the build image in R2. */
export async function saveHotspotSceneImage(
  sceneId: string,
  bytes: Uint8Array,
  actor: string,
): Promise<{
  imageKey: string;
  image: string;
  contentType: string;
  width: number;
  height: number;
}> {
  if (bytes.byteLength === 0) {
    throw new HotspotError("HOTSPOT_IMAGE_INVALID", "Choose an image file to upload.");
  }
  if (bytes.byteLength > HOTSPOT_IMAGE_MAX_BYTES) {
    throw new HotspotError("HOTSPOT_IMAGE_TOO_LARGE", "Keep the build image under 8 MB.", 413);
  }
  const info = readImageInfo(bytes);
  if (!info || info.width <= 0 || info.height <= 0) {
    throw new HotspotError(
      "HOTSPOT_IMAGE_INVALID",
      "The build photo must be a valid JPEG, PNG or WebP image.",
    );
  }

  const db = getD1();
  const existing = await db
    .prepare("SELECT image_key AS imageKey FROM shop_hotspot_scenes WHERE id = ? LIMIT 1")
    .bind(sceneId)
    .first<{ imageKey: string | null }>();
  if (!existing) throw new HotspotError("HOTSPOT_NOT_FOUND", "Build scene not found.", 404);

  const rawBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  const hash = await sha256Hex(rawBuffer);
  const ext = extensionForMime(info.type);
  const key = `shop-hotspots/${sceneId}/${hash.slice(0, 24)}.${ext}`;

  await env.BUCKET.put(key, rawBuffer, { httpMetadata: { contentType: info.type } });

  const saved = await db
    .prepare(
      "UPDATE shop_hotspot_scenes SET image_key = ?, updated_by = ?, updated_at = ? WHERE id = ?",
    )
    .bind(key, actor, new Date().toISOString(), sceneId)
    .run();
  if (!wroteRow(saved)) {
    await env.BUCKET.delete(key).catch(() => {});
    throw new HotspotError("HOTSPOT_NOT_FOUND", "Build scene not found.", 404);
  }

  if (existing.imageKey && existing.imageKey !== key) {
    await env.BUCKET.delete(existing.imageKey).catch(() => {});
  }

  return {
    imageKey: key,
    image: studioImagePath(sceneId, key) ?? "",
    contentType: info.type,
    width: info.width,
    height: info.height,
  };
}

/** Reads a hotspot scene image from R2; enforces published status on public routes. */
export async function readHotspotSceneImage(
  sceneId: string,
  requirePublished: boolean,
): Promise<{ body: BodyInit; contentType: string } | null> {
  const row = await getD1()
    .prepare(
      `SELECT image_key AS imageKey
       FROM shop_hotspot_scenes
       WHERE id = ? ${requirePublished ? "AND status = 'published'" : ""}
       LIMIT 1`,
    )
    .bind(sceneId)
    .first<{ imageKey: string | null }>();
  if (!row?.imageKey) return null;

  const object = await env.BUCKET.get(row.imageKey);
  if (!object) return null;

  return {
    body: object.body,
    contentType: object.httpMetadata?.contentType ?? contentTypeFromKey(row.imageKey),
  };
}

/** Wraps hotspot route handlers with consistent error mapping and logging. */
export async function hotspotReply(
  request: Request,
  scope: string,
  run: () => Promise<Response>,
): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof HotspotError) {
      return apiError(error.code, error.message, error.status);
    }
    if (error instanceof BrandStudioInputError) {
      return apiError(error.code, error.message, error.status);
    }
    if (error instanceof SyntaxError) {
      return apiError("INVALID_JSON", "Send valid JSON.", 400);
    }
    if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError")) {
      logError(scope, error, { request, status: 503 });
    }
    return apiError(
      "HOTSPOTS_UNAVAILABLE",
      "Build hotspots are unavailable right now. Try again soon.",
      503,
    );
  }
}

export const privateHotspotJson = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
