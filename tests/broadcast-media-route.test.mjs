import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

function makeBucket(files) {
  return {
    async head(key) {
      const data = files[key];
      if (!data) return null;
      return { size: data.byteLength, etag: `"etag-${key}"`, httpEtag: `"etag-${key}"` };
    },
    async get(key, options) {
      const data = files[key];
      if (!data) return null;
      const slice = options?.range
        ? data.subarray(options.range.offset, options.range.offset + options.range.length)
        : data;
      return {
        body: new Blob([slice]).stream(),
        etag: `"etag-${key}"`,
        httpEtag: `"etag-${key}"`,
      };
    },
  };
}

test("/broadcast-media/[file] serves allowed R2 videos with range support and rejects invalid names", async () => {
  const mp4Bytes = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const webmBytes = new Uint8Array([10, 11, 12, 13]);
  const bucket = makeBucket({
    "broadcast-media/tngo-prs-teaser-berger-v2-16x9-1080p.mp4": mp4Bytes,
    "broadcast-media/clip.webm": webmBytes,
  });
  const r2Range = await load("lib/server/r2-range.ts", {
    apiError: (code, message, status) => Response.json({ error: { code, message } }, { status }),
  });
  const route = await load("app/broadcast-media/[file]/route.ts", {
    ...r2Range,
    getMediaBucket: () => bucket,
  });

  // Invalid filenames fail closed with 404
  for (const bad of ["../secret.mp4", "UpperCase.mp4", "nested/file.mp4", "readme.txt", ".mp4"]) {
    const res = await route.GET(new Request("https://tngo.tv/broadcast-media/x"), {
      params: Promise.resolve({ file: bad }),
    });
    assert.equal(res.status, 404, bad);
    assert.equal(res.headers.get("cache-control"), "no-store");
  }

  // HEAD returns 200 with metadata and immutable cache header
  const headRes = await route.HEAD(
    new Request("https://tngo.tv/broadcast-media/tngo-prs-teaser-berger-v2-16x9-1080p.mp4", {
      method: "HEAD",
    }),
    { params: Promise.resolve({ file: "tngo-prs-teaser-berger-v2-16x9-1080p.mp4" }) },
  );
  assert.equal(headRes.status, 200);
  assert.equal(headRes.headers.get("content-type"), "video/mp4");
  assert.equal(headRes.headers.get("content-length"), "10");
  assert.equal(headRes.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal(headRes.headers.get("accept-ranges"), "bytes");

  // Byte-range GET returns 206 with exact slice
  const rangeRes = await route.GET(
    new Request("https://tngo.tv/broadcast-media/tngo-prs-teaser-berger-v2-16x9-1080p.mp4", {
      headers: { range: "bytes=2-5" },
    }),
    { params: Promise.resolve({ file: "tngo-prs-teaser-berger-v2-16x9-1080p.mp4" }) },
  );
  assert.equal(rangeRes.status, 206);
  assert.equal(rangeRes.headers.get("content-range"), "bytes 2-5/10");
  assert.deepEqual(new Uint8Array(await rangeRes.arrayBuffer()), new Uint8Array([2, 3, 4, 5]));

  // WebM mime type
  const webmRes = await route.GET(new Request("https://tngo.tv/broadcast-media/clip.webm"), {
    params: Promise.resolve({ file: "clip.webm" }),
  });
  assert.equal(webmRes.status, 200);
  assert.equal(webmRes.headers.get("content-type"), "video/webm");

  // Missing object returns 404
  const missingRes = await route.GET(new Request("https://tngo.tv/broadcast-media/missing.mp4"), {
    params: Promise.resolve({ file: "missing.mp4" }),
  });
  assert.equal(missingRes.status, 404);

  // Storage errors fail closed with 503
  const failingRoute = await load("app/broadcast-media/[file]/route.ts", {
    ...r2Range,
    getMediaBucket: () => ({
      async head() {
        throw new Error("boom");
      },
    }),
  });
  const errRes = await failingRoute.GET(
    new Request("https://tngo.tv/broadcast-media/tngo-prs-teaser-berger-v2-16x9-1080p.mp4"),
    { params: Promise.resolve({ file: "tngo-prs-teaser-berger-v2-16x9-1080p.mp4" }) },
  );
  assert.equal(errRes.status, 503);
  assert.equal(errRes.headers.get("cache-control"), "no-store");
});
