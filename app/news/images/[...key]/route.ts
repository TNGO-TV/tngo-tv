import { env } from "cloudflare:workers";
import { HERO_WIDTHS } from "../../../../lib/domain/news-image";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ key: string[] }> };
type ImagesBinding = { input(stream: ReadableStream): { transform(o: Record<string, unknown>): { output(o: { format: string; quality: number }): Promise<{ response(): Response }> } } };
type ImageEnv = { BUCKET: R2Bucket; IMAGES?: ImagesBinding };

const CACHE = "public, max-age=31536000, immutable"; // the file name contains the photo's fingerprint

/** Serves an article's headline photo from TNGO storage, scaled to a standard width (never cropped). */
export async function GET(request: Request, { params }: Props) {
  const { key } = await params;
  const path = key.join("/");
  if (!/^[a-z0-9-]+\/[0-9a-f]{16}\.(jpg|png|webp)$/.test(path)) return new Response("Not found", { status: 404 });
  const settings = env as unknown as ImageEnv;
  const object = await settings.BUCKET.get(`news/hero/${path}`);
  if (!object) return new Response("Not found", { status: 404 });
  const width = Number(new URL(request.url).searchParams.get("w") ?? "0");
  if (settings.IMAGES && (HERO_WIDTHS as readonly number[]).includes(width)) {
    try {
      const accept = request.headers.get("accept") ?? "";
      const format = accept.includes("image/avif") ? "image/avif" : accept.includes("image/webp") ? "image/webp" : "image/jpeg";
      const resized = (await settings.IMAGES.input(object.body).transform({ width, fit: "scale-down" }).output({ format, quality: 82 })).response();
      const headers = new Headers(resized.headers);
      headers.set("cache-control", CACHE); headers.set("vary", "Accept");
      return new Response(resized.body, { status: 200, headers });
    } catch {
      const again = await settings.BUCKET.get(`news/hero/${path}`);
      if (!again) return new Response("Not found", { status: 404 });
      return new Response(again.body, { headers: { "content-type": again.httpMetadata?.contentType ?? "image/jpeg", "cache-control": CACHE } });
    }
  }
  return new Response(object.body, { headers: { "content-type": object.httpMetadata?.contentType ?? "image/jpeg", "cache-control": CACHE } });
}
