import { getD1 } from "../../db";
import { DEFAULT_SHOP_CMS, sanitizeShopCms, type ShopStorefrontCms } from "../domain/shop-cms";

type CmsRow = {
  draft_json: string;
  published_json: string | null;
  status: string;
  version: number;
  updated_by: string | null;
  updated_at: string | null;
  published_at: string | null;
};

export type ShopCmsState = {
  draft: ShopStorefrontCms;
  published: ShopStorefrontCms;
  status: string;
  version: number;
  updatedBy: string | null;
  updatedAt: string | null;
  publishedAt: string | null;
};

function parseJsonSafe(raw: string | null | undefined): ShopStorefrontCms {
  if (!raw) return DEFAULT_SHOP_CMS;
  try {
    return sanitizeShopCms(JSON.parse(raw));
  } catch {
    return DEFAULT_SHOP_CMS;
  }
}

/** Public read used by shop.tngo.tv homepage, product pages, and cart upsells. Fails open to luxury defaults. */
export async function getPublishedShopCms(): Promise<ShopStorefrontCms> {
  try {
    const row = await getD1()
      .prepare("SELECT published_json FROM shop_storefront_cms WHERE id = 'default' LIMIT 1")
      .first<{ published_json: string | null }>();
    return parseJsonSafe(row?.published_json);
  } catch {
    return DEFAULT_SHOP_CMS;
  }
}

/** Studio read used by shop.tngo.tv/cms control room. */
export async function getShopCmsState(): Promise<ShopCmsState> {
  const row = await getD1()
    .withSession("first-primary")
    .prepare(
      "SELECT draft_json, published_json, status, version, updated_by, updated_at, published_at FROM shop_storefront_cms WHERE id = 'default' LIMIT 1",
    )
    .first<CmsRow>();

  if (!row) {
    return {
      draft: DEFAULT_SHOP_CMS,
      published: DEFAULT_SHOP_CMS,
      status: "default",
      version: 0,
      updatedBy: null,
      updatedAt: null,
      publishedAt: null,
    };
  }

  return {
    draft: parseJsonSafe(row.draft_json),
    published: parseJsonSafe(row.published_json),
    status: row.status || "draft",
    version: Number(row.version ?? 1),
    updatedBy: row.updated_by ?? null,
    updatedAt: row.updated_at ?? null,
    publishedAt: row.published_at ?? null,
  };
}

export async function saveShopCms(input: {
  data: unknown;
  publish: boolean;
  actor: string;
}): Promise<ShopCmsState> {
  const clean = sanitizeShopCms(input.data);
  const serialized = JSON.stringify(clean);

  if (input.publish) {
    await getD1()
      .withSession("first-primary")
      .prepare(
        `INSERT INTO shop_storefront_cms(id, draft_json, published_json, status, version, updated_by, updated_at, published_at)
         VALUES('default', ?, ?, 'published', 1, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
         ON CONFLICT(id) DO UPDATE SET
           draft_json = excluded.draft_json,
           published_json = excluded.published_json,
           status = 'published',
           version = shop_storefront_cms.version + 1,
           updated_by = excluded.updated_by,
           updated_at = CURRENT_TIMESTAMP,
           published_at = CURRENT_TIMESTAMP`,
      )
      .bind(serialized, serialized, input.actor)
      .run();
  } else {
    await getD1()
      .withSession("first-primary")
      .prepare(
        `INSERT INTO shop_storefront_cms(id, draft_json, published_json, status, version, updated_by, updated_at)
         VALUES('default', ?, NULL, 'draft', 1, ?, CURRENT_TIMESTAMP)
         ON CONFLICT(id) DO UPDATE SET
           draft_json = excluded.draft_json,
           status = 'draft',
           version = shop_storefront_cms.version + 1,
           updated_by = excluded.updated_by,
           updated_at = CURRENT_TIMESTAMP`,
      )
      .bind(serialized, input.actor)
      .run();
  }

  return getShopCmsState();
}
