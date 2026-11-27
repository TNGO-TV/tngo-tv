import {
  HERO_WIDTHS,
  originalPhotoProblem,
  readImageInfo,
} from "../domain/news-image";

export type NewsPhotoEnv = {
  BUCKET: R2Bucket;
  IMAGES: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: {
          format: string;
          quality: number;
        }): Promise<{ response(): Response }>;
      };
    };
  };
};

export function variantKey(key: string, width: number) {
  return key.replace(/1920\.webp$/, width + ".webp");
}

async function fingerprint(bytes: Uint8Array<ArrayBuffer>) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...digest.slice(0, 16)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function prepareNewsPhoto(
  env: NewsPhotoEnv,
  slug: string,
  bytes: Uint8Array,
  focalY = 0.5,
) {
  const info = readImageInfo(bytes);
  const problem = originalPhotoProblem(info, bytes.byteLength);
  if (!info || problem) throw new Error(problem ?? "Unreadable image.");
  if (!Number.isFinite(focalY) || focalY < 0 || focalY > 1)
    throw new Error("Focal height must be between zero and one.");
  const source = new Blob([new Uint8Array(bytes)]);
  const hash = await fingerprint(new Uint8Array(await source.arrayBuffer()));
  const original = `news/original/${slug}/${hash}.${info.type.split("/")[1]}`;
  const cut = await fingerprint(
    new TextEncoder().encode(`v1/${hash}/${focalY}`),
  );
  const key = `${slug}/${cut}/1920.webp`;
  await env.BUCKET.put(original, source.stream(), {
    httpMetadata: { contentType: info.type },
  });
  for (const width of HERO_WIDTHS) {
    const height = (width * 9) / 16;
    const result = await env.IMAGES.input(source.stream())
      .transform({
        width,
        height,
        fit: "cover",
        gravity: { x: 0.5, y: focalY, mode: "box-center" },
      })
      .output({ format: "image/webp", quality: 85 });
    const response = result.response();
    if (!response.ok) throw new Error("Headline photo processing failed.");
    const output = new Uint8Array(await response.arrayBuffer());
    const dimensions = readImageInfo(output);
    if (
      dimensions?.type !== "image/webp" ||
      dimensions.width !== width ||
      dimensions.height !== height
    )
      throw new Error(
        "The headline photo could not be rendered at the required dimensions.",
      );
    await env.BUCKET.put("news/hero/" + variantKey(key, width), output, {
      httpMetadata: { contentType: "image/webp" },
      customMetadata: { original },
    });
  }
  return { key, width: 1920, height: 1080 };
}

/** The previous import already retained the original in R2. Commit the switch only after every size exists. */
export async function backfillNewsPhoto(
  env: NewsPhotoEnv & { DB: D1Database },
) {
  const row = await env.DB.prepare(
    `SELECT slug, hero_image_key AS key FROM published_news
    WHERE hero_image_key IS NOT NULL AND hero_image_key NOT LIKE '%/1920.webp'
    AND hero_width>=1920 AND hero_width*3>=hero_height*4 AND hero_width*9<=hero_height*16
    ORDER BY published_at LIMIT 1`,
  ).first<{ slug: string; key: string }>();
  if (!row) return;
  const object = await env.BUCKET.get("news/hero/" + row.key);
  if (!object)
    throw new Error("Stored headline photo is missing for " + row.slug);
  const photo = await prepareNewsPhoto(
    env,
    row.slug,
    new Uint8Array(await object.arrayBuffer()),
  );
  await env.DB.prepare(
    `UPDATE news_articles SET hero_image_key=?, hero_width=?, hero_height=?
    WHERE slug=? AND state='Published' AND hero_image_key=?`,
  )
    .bind(photo.key, photo.width, photo.height, row.slug, row.key)
    .run();
}

export async function storeBodyPhoto(
  env: NewsPhotoEnv,
  slug: string,
  file: File,
) {
  const response = (
    await env.IMAGES.input(file.stream())
      .transform({ width: 1920, fit: "scale-down" })
      .output({ format: "image/webp", quality: 85 })
  ).response();
  if (!response.ok) throw new Error("The body image could not be processed.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (readImageInfo(bytes)?.type !== "image/webp")
    throw new Error("The body image could not be processed.");
  const name = (await fingerprint(bytes)) + ".webp";
  await env.BUCKET.put(`news/body/${slug}/${name}`, bytes, {
    httpMetadata: { contentType: "image/webp" },
  });
  return `/news/body-images/${slug}/${name}`;
}

/** The copy deck identifies these two approved banners, both available at newsroom resolution. */
export async function prepareLaunchDraftPhotos(
  env: NewsPhotoEnv & { DB: D1Database; ASSETS: Fetcher },
) {
  const banners = [
    ["hardy-rifles", "/hardy/carbon-hunter-hero.webp"],
    ["archon-firearms", "/brands/archon/media/archon-pistol-lineup-red-wide.webp"],
  ] as const;
  for (const [brand, path] of banners) {
    const row = await env.DB.prepare(
      "SELECT slug, version FROM news_articles WHERE source_row_id=? AND source='studio' AND state='Draft' AND hero_image_key IS NULL",
    ).bind("studio:launch:" + brand).first<{ slug: string; version: number }>();
    if (!row) continue;
    const source = await env.ASSETS.fetch(new Request(new URL(path, "https://tngo.tv")));
    if (!source.ok) throw new Error("The approved draft photo is unavailable for " + brand);
    const photo = await prepareNewsPhoto(env, row.slug, new Uint8Array(await source.arrayBuffer()));
    await env.DB.prepare(
      "UPDATE news_articles SET hero_image_key=?, hero_width=?, hero_height=?, version=version+1 WHERE slug=? AND version=? AND state='Draft' AND hero_image_key IS NULL",
    ).bind(photo.key, photo.width, photo.height, row.slug, row.version).run();
  }
}
