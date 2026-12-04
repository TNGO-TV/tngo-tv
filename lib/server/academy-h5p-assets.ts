import { academyH5pRelease } from "./academy-h5p-release";
import { h5pFilePath } from "./academy-h5p-content-storage";

export async function h5pAssetResponse(request: Request, bucket: R2Bucket, path: string) {
  h5pFilePath(path);
  const [group, id, ...rest] = path.split("/");
  const filename = group === "libraries" ? rest.join("/") : [id, ...rest].join("/");
  const entry =
    group === "libraries" ? academyH5pRelease.libraries[id] : academyH5pRelease.framework[group];
  const asset = entry?.files[filename];
  if (!asset || asset.size > 16 * 1024 * 1024) return new Response(null, { status: 404 });
  const key = `academy/h5p/libraries/${academyH5pRelease.id}/${group === "libraries" ? id : "framework/" + group}/${filename}`;
  const object = await bucket.get(key);
  if (!object || object.size !== asset.size) return new Response(null, { status: 503 });
  const bytes = await object.arrayBuffer();
  // Asset paths are trusted but R2 bytes must still match the reviewed source.
  const actual = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  if (actual !== asset.sha256) return new Response(null, { status: 503 });
  const extension = filename.split(".").at(-1)?.toLowerCase();
  const type: Record<string, string> = {
    js: "application/javascript",
    css: "text/css",
    json: "application/json",
    svg: "image/svg+xml",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    woff: "font/woff",
    woff2: "font/woff2",
    ttf: "font/ttf",
  };
  return new Response(request.method === "HEAD" ? null : bytes, {
    headers: {
      "content-type": type[extension ?? ""] ?? "application/octet-stream",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      etag: `"${asset.sha256}"`,
      "content-length": String(asset.size),
    },
  });
}
