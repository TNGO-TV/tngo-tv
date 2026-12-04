import { env } from "cloudflare:workers";

type ImagesBinding = {
  input(body: ReadableStream): {
    transform(options: { width: number }): {
      output(options: {
        format: "image/webp" | "image/avif";
        quality: number;
      }): Promise<{ response(): Response }>;
    };
  };
};
/** Width-only resizing preserves the complete frame; no crop, pad or stretch options. */
export async function watchImageResponse(
  body: ReadableStream,
  contentType: string,
  request: Request,
  width: number,
) {
  const images = (env as unknown as { IMAGES?: ImagesBinding }).IMAGES;
  const versioned = Boolean(new URL(request.url).searchParams.get("v"));
  const headers = {
    "cache-control": versioned ? "public, max-age=31536000, immutable" : "no-store",
    "x-content-type-options": "nosniff",
    vary: "Accept",
  };
  if (images && !contentType.includes("webp") && !contentType.includes("avif")) {
    const format = request.headers.get("accept")?.includes("image/avif")
      ? "image/avif"
      : "image/webp";
    const output = await images.input(body).transform({ width }).output({ format, quality: 85 });
    const response = output.response();
    return new Response(response.body, { headers: { ...headers, "content-type": format } });
  }
  return new Response(body, { headers: { ...headers, "content-type": contentType } });
}
