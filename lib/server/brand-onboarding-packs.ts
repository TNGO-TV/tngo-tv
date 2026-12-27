import { getD1 } from "../../db";
import { autoGenerateProductSeo, slugifyProductTitle } from "../domain/shop-seo";
import { saveShopProduct, type ShopDatabase } from "./shop";

export type BrandPackSocial = { label: string; url: string };

export type BrandPackFeaturedProduct = {
  title: string;
  priceMinor: number;
  sku?: string;
  description?: string;
  productUrl?: string;
  requiresFfl?: boolean;
};

export type BrandOnboardingPackRow = {
  id: string;
  slug: string;
  brand_name: string;
  tagline: string | null;
  about: string | null;
  website_url: string | null;
  store_url: string | null;
  contact_name: string | null;
  contact_email: string;
  contact_phone: string | null;
  social_links_json: string;
  banner_key: string | null;
  logo_key: string | null;
  mark_key: string | null;
  featured_video_url: string | null;
  featured_products_json: string;
  status: "submitted" | "published" | "archived";
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type BrandOnboardingPackView = {
  id: string;
  slug: string;
  brandName: string;
  tagline: string | null;
  about: string | null;
  websiteUrl: string | null;
  storeUrl: string | null;
  contactName: string | null;
  contactEmail: string;
  contactPhone: string | null;
  socialLinks: BrandPackSocial[];
  bannerUrl: string | null;
  logoUrl: string | null;
  markUrl: string | null;
  featuredVideoUrl: string | null;
  featuredProducts: BrandPackFeaturedProduct[];
  status: "submitted" | "published" | "archived";
  publishedAt: string | null;
  createdAt: string;
};

export class BrandPackError extends Error {
  constructor(
    readonly code: string,
    readonly status = 400,
  ) {
    super(code);
  }
}

function cleanText(raw: unknown, max: number, allowNewlines = false): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "string") throw new BrandPackError("INVALID_INPUT");
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const ctrl = allowNewlines
    ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/
    : /[\u0000-\u001f\u007f]/;
  if (trimmed.length > max || ctrl.test(trimmed)) throw new BrandPackError("INVALID_INPUT");
  return trimmed;
}

function cleanUrl(raw: unknown): string | null {
  const value = cleanText(raw, 400);
  if (!value) return null;
  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const parsed = new URL(candidate);
    if (!["http:", "https:"].includes(parsed.protocol)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function createPackUploadToken(packId: string, secret = "tngo-brand-pack-v1") {
  return hmacHex(secret, `brand-pack-upload:${packId}`);
}

export async function verifyPackUploadToken(
  packId: string,
  token: string,
  secret = "tngo-brand-pack-v1",
) {
  if (!token || token.length !== 64) return false;
  const expected = await createPackUploadToken(packId, secret);
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
  }
  return diff === 0;
}

export function detectImageExtension(bytes: Uint8Array): { ext: string; mime: string } | null {
  if (bytes.length < 12) return null;
  // PNG
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { ext: "png", mime: "image/png" };
  }
  // JPEG
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  // WebP (RIFF....WEBP)
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: "webp", mime: "image/webp" };
  }
  return null;
}

export async function createBrandOnboardingPack(
  input: Record<string, unknown>,
  db: ShopDatabase = getD1(),
  secret = "tngo-brand-pack-v1",
) {
  const brandName = cleanText(input.brandName, 120);
  if (!brandName) throw new BrandPackError("BRAND_NAME_REQUIRED");
  const contactEmail = cleanText(input.contactEmail, 160);
  if (!contactEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    throw new BrandPackError("CONTACT_EMAIL_REQUIRED");
  }

  const slug = slugifyProductTitle(brandName) || `brand-${Date.now()}`;
  const tagline = cleanText(input.tagline, 200);
  const about = cleanText(input.about, 4000, true);
  const websiteUrl = cleanUrl(input.websiteUrl);
  const storeUrl = cleanUrl(input.storeUrl);
  const contactName = cleanText(input.contactName, 120);
  const contactPhone = cleanText(input.contactPhone, 40);
  const featuredVideoUrl = cleanUrl(input.featuredVideoUrl);

  const socialLinks: BrandPackSocial[] = [];
  if (Array.isArray(input.socialLinks)) {
    for (const item of input.socialLinks.slice(0, 8)) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const label = cleanText(obj.label, 40);
      const url = cleanUrl(obj.url);
      if (label && url) socialLinks.push({ label, url });
    }
  }

  // Strictly cap featured products at 4 per owner requirement
  const featuredProducts: BrandPackFeaturedProduct[] = [];
  if (Array.isArray(input.featuredProducts)) {
    for (const item of input.featuredProducts.slice(0, 4)) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const title = cleanText(obj.title, 180);
      const priceMinor =
        typeof obj.priceMinor === "number" &&
        Number.isSafeInteger(obj.priceMinor) &&
        obj.priceMinor > 0
          ? Math.min(obj.priceMinor, 99999999)
          : 0;
      if (!title || priceMinor <= 0) continue;
      featuredProducts.push({
        title,
        priceMinor,
        sku: cleanText(obj.sku, 64) ?? undefined,
        description: cleanText(obj.description, 1000, true) ?? undefined,
        productUrl: cleanUrl(obj.productUrl) ?? undefined,
        requiresFfl: Boolean(obj.requiresFfl),
      });
    }
  }

  const id = `bpack_${crypto.randomUUID()}`;
  await db
    .prepare(
      `INSERT INTO brand_onboarding_packs(
        id,slug,brand_name,tagline,about,website_url,store_url,
        contact_name,contact_email,contact_phone,social_links_json,
        featured_video_url,featured_products_json,status
      ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'submitted')`,
    )
    .bind(
      id,
      slug,
      brandName,
      tagline,
      about,
      websiteUrl,
      storeUrl,
      contactName,
      contactEmail,
      contactPhone,
      JSON.stringify(socialLinks),
      featuredVideoUrl,
      JSON.stringify(featuredProducts),
    )
    .run();

  const uploadToken = await createPackUploadToken(id, secret);
  return { id, slug, uploadToken };
}

export async function attachBrandPackMedia(
  packId: string,
  slot: "banner" | "logo" | "mark",
  bytes: Uint8Array,
  bucket: Pick<R2Bucket, "put">,
  db: ShopDatabase = getD1(),
) {
  if (bytes.byteLength === 0 || bytes.byteLength > 8 * 1024 * 1024) {
    throw new BrandPackError("IMAGE_TOO_LARGE", 413);
  }
  const detected = detectImageExtension(bytes);
  if (!detected) throw new BrandPackError("IMAGE_FORMAT_INVALID", 400);

  const existing = await db
    .prepare("SELECT id FROM brand_onboarding_packs WHERE id=?")
    .bind(packId)
    .first<{ id: string }>();
  if (!existing) throw new BrandPackError("PACK_NOT_FOUND", 404);

  const key = `brand-packs/${packId}/${slot}-${crypto.randomUUID()}.${detected.ext}`;
  await bucket.put(key, bytes, { httpMetadata: { contentType: detected.mime } });

  const column = slot === "banner" ? "banner_key" : slot === "logo" ? "logo_key" : "mark_key";
  await db
    .prepare(
      `UPDATE brand_onboarding_packs SET ${column}=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`,
    )
    .bind(key, packId)
    .run();

  return { saved: true, slot, key };
}

function packMediaUrl(packId: string, slot: "banner" | "logo" | "mark", key: string | null) {
  if (!key) return null;
  if (key.startsWith("/")) return key;
  return `/api/studio/brand-packs/${encodeURIComponent(packId)}/media/${slot}`;
}

function maskPackEmail(email: string): string {
  const trimmed = email.trim();
  const at = trimmed.indexOf("@");
  if (at <= 0) return "";
  return `${trimmed[0]}***@${trimmed.slice(at + 1)}`;
}

export function mapBrandPackRow(
  row: BrandOnboardingPackRow,
  options: { includeContacts?: boolean } = {},
): BrandOnboardingPackView {
  const includeContacts = options.includeContacts === true;
  return {
    id: row.id,
    slug: row.slug,
    brandName: row.brand_name,
    tagline: row.tagline,
    about: row.about,
    websiteUrl: row.website_url,
    storeUrl: row.store_url,
    contactName: includeContacts ? row.contact_name : null,
    contactEmail: includeContacts ? row.contact_email : maskPackEmail(row.contact_email),
    contactPhone: includeContacts ? row.contact_phone : null,
    socialLinks: safeJson<BrandPackSocial[]>(row.social_links_json, []),
    bannerUrl: packMediaUrl(row.id, "banner", row.banner_key),
    logoUrl: packMediaUrl(row.id, "logo", row.logo_key),
    markUrl: packMediaUrl(row.id, "mark", row.mark_key),
    featuredVideoUrl: row.featured_video_url,
    featuredProducts: safeJson<BrandPackFeaturedProduct[]>(row.featured_products_json, []).slice(
      0,
      4,
    ),
    status: row.status,
    publishedAt: row.published_at,
    createdAt: row.created_at,
  };
}

export async function listBrandOnboardingPacks(db: ShopDatabase = getD1()) {
  const { results } = await db
    .prepare("SELECT * FROM brand_onboarding_packs ORDER BY created_at DESC LIMIT 100")
    .all<BrandOnboardingPackRow>();
  return (results ?? []).map((row) => mapBrandPackRow(row, { includeContacts: false }));
}

export async function getBrandOnboardingPackContact(packId: string, db: ShopDatabase = getD1()) {
  const row = await db
    .prepare(
      "SELECT id, contact_name, contact_email, contact_phone FROM brand_onboarding_packs WHERE id = ? LIMIT 1",
    )
    .bind(packId)
    .first<{
      id: string;
      contact_name: string | null;
      contact_email: string;
      contact_phone: string | null;
    }>();
  if (!row) throw new BrandPackError("PACK_NOT_FOUND", 404);
  return {
    id: row.id,
    contactName: row.contact_name,
    contactEmail: row.contact_email,
    contactPhone: row.contact_phone,
  };
}

/** 3-minute Studio cloud publish: seeds up to 4 featured products into shop_products with auto-SEO and marks pack published. */
export async function publishBrandOnboardingPack(
  packId: string,
  options: { publishProducts?: boolean } = {},
  db: ShopDatabase = getD1(),
) {
  const row = await db
    .prepare("SELECT * FROM brand_onboarding_packs WHERE id=?")
    .bind(packId)
    .first<BrandOnboardingPackRow>();
  if (!row) throw new BrandPackError("PACK_NOT_FOUND", 404);

  const products = safeJson<BrandPackFeaturedProduct[]>(row.featured_products_json, []).slice(0, 4);
  let productsCreated = 0;
  let productsUpdated = 0;

  for (const item of products) {
    const slug = slugifyProductTitle(`${row.brand_name} ${item.title}`);
    const seo = autoGenerateProductSeo({
      title: item.title,
      brand: row.brand_name,
      description: item.description,
      priceMinor: item.priceMinor,
      requiresFfl: item.requiresFfl,
    });
    const existing = await db
      .prepare("SELECT id, version FROM shop_products WHERE slug=?")
      .bind(slug)
      .first<{ id: string; version: number }>();

    const payload = {
      ...(existing ? { id: existing.id, version: existing.version } : {}),
      title: item.title,
      slug,
      brand: row.brand_name,
      sku: item.sku ?? null,
      description: item.description ?? null,
      priceMinor: item.priceMinor,
      stock: 10,
      status: options.publishProducts ? "published" : "draft",
      featured: true,
      requiresFfl: Boolean(item.requiresFfl),
      fulfillmentType: item.requiresFfl ? "ffl" : "direct",
      seoTitle: seo.seoTitle,
      seoDescription: seo.seoDescription,
      seoFocusKeyword: seo.seoFocusKeyword,
      imageAlt: seo.imageAlt,
    };
    await saveShopProduct(payload, db);
    if (existing) productsUpdated += 1;
    else productsCreated += 1;
  }

  await db
    .prepare(
      "UPDATE brand_onboarding_packs SET status='published', published_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP WHERE id=?",
    )
    .bind(packId)
    .run();

  return {
    published: true,
    id: row.id,
    slug: row.slug,
    brandName: row.brand_name,
    productsCreated,
    productsUpdated,
  };
}
