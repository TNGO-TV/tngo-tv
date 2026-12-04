import { env } from "cloudflare:workers";
import { SocialError } from "../domain/social";

/** Reuse the Images binding already consumed by the Worker's image optimizer. */
export function socialImages(): ImagesBinding {
  const images = (env as unknown as { IMAGES?: ImagesBinding }).IMAGES;
  if (!images) throw new SocialError("IMAGE_RESIZING_NOT_CONFIGURED", 503);
  return images;
}
export async function renderSocialImage(stream: ReadableStream, width: number, accept: string) {
  const format = accept.includes("image/avif") ? "image/avif" : "image/webp";
  const result = await socialImages()
    .input(stream)
    .transform({ width, height: Math.round((width * 5) / 4), fit: "cover" })
    .output({ format, quality: 85 });
  return result.response();
}
