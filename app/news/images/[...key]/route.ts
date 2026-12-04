import { logError } from "../../../../lib/server/log";
import { env } from "cloudflare:workers";
import { getNewsArticle } from "../../../../lib/server/news";
import { variantKey } from "../../../../lib/server/news-photo";
import { HERO_WIDTHS } from "../../../../lib/domain/news-image";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ key: string[] }> };
type ImagesBinding = {
  input(stream: ReadableStream): {
    transform(o: Record<string, unknown>): {
      output(o: { format: string; quality: number }): Promise<{ response(): Response }>;
    };
  };
};
type ImageEnv = { BUCKET: R2Bucket; IMAGES?: ImagesBinding };

const CACHE = "public, max-age=31536000, immutable"; // the file name contains the photo's fingerprint

/** Serves an article's headline photo from TNGO storage, scaled to a standard width (never cropped). */
export async function GET(request: Request, { params }: Props) {
  const { key } = await params;
  const path = key.join("/");
  const derivative = /^[a-z0-9-]+\/[0-9a-f]{32}\/1920\.webp$/.test(path);
  if (!derivative && !/^[a-z0-9-]+\/[0-9a-f]{16}\.(jpg|png|webp)$/.test(path))
    return new Response("Not found", { status: 404 });
  const article = await getNewsArticle(key[0]);
  if (!article || article.heroImageKey !== path) return new Response("Not found", { status: 404 });
  const settings = env as unknown as ImageEnv;
  if (derivative) {
    const width = Number(new URL(request.url).searchParams.get("w") ?? 1920);
    if (!(HERO_WIDTHS as readonly number[]).includes(width))
      return new Response("Invalid width", { status: 400 });
    const stored = await settings.BUCKET.get("news/hero/" + variantKey(path, width));
    if (!stored) return new Response("Not found", { status: 404 });
    return new Response(stored.body, {
      headers: { "content-type": "image/webp", "cache-control": "private, no-cache" },
    });
  }
  const object = await settings.BUCKET.get(`news/hero/${path}`);
  if (!object) return new Response("Not found", { status: 404 });
  const width = Number(new URL(request.url).searchParams.get("w") ?? "0");
  if (settings.IMAGES && (HERO_WIDTHS as readonly number[]).includes(width)) {
    try {
      const accept = request.headers.get("accept") ?? "";
      const format = accept.includes("image/avif")
        ? "image/avif"
        : accept.includes("image/webp")
          ? "image/webp"
          : "image/jpeg";
      const resized = (
        await settings.IMAGES.input(object.body)
          .transform({ width, fit: "scale-down" })
          .output({ format, quality: 82 })
      ).response();
      const headers = new Headers(resized.headers);
      headers.set("cache-control", CACHE);
      headers.set("vary", "Accept");
      return new Response(resized.body, { status: 200, headers });
    } catch (error) {
      const again = await settings.BUCKET.get(`news/hero/${path}`);
      if (!again) return new Response("Not found", { status: 404 });
      const failure = error as { name?: string; status?: number } | null;
      if (
        !request?.signal?.aborted &&
        failure?.name !== "AbortError" &&
        !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
      ) {
        logError("public.news.resize", error, { request });
      }

      return new Response(again.body, {
        headers: {
          "content-type": again.httpMetadata?.contentType ?? "image/jpeg",
          "cache-control": CACHE,
        },
      });
    }
  }
  return new Response(object.body, {
    headers: {
      "content-type": object.httpMetadata?.contentType ?? "image/jpeg",
      "cache-control": CACHE,
    },
  });
}
