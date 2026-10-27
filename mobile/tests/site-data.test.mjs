import test from "node:test";
import assert from "node:assert/strict";
import {
  parseChannels,
  parseCourses,
  parseNews,
  siteImage,
  localPath,
} from "../src/site-data.ts";
import { parseManifest, parseBrand } from "../src/catalogue.ts";
import { allowedPath, createTransport } from "../src/transport.ts";

test("public reads use explicit website APIs without opening arbitrary or write routes", async () => {
  for (const path of [
    "/api/v1/news",
    "/api/v1/channels/founding-brands",
    "/api/academy/odoo/catalog",
  ]) {
    assert.equal(allowedPath(path), true);
    assert.equal(allowedPath(path, true), false);
  }
  for (const path of [
    "/api/studio/news/import",
    "/api/academy/odoo/invalidate-cache",
    "/api/v1/news?secret=x",
  ])
    assert.equal(allowedPath(path), false);
  let called = false;
  const api = createTransport(
    "https://tngotv.com",
    async () => null,
    async () => {
      called = true;
      return Response.json([]);
    },
  );
  await assert.rejects(
    api.request("/api/v1/news", (v) => v, { body: {}, idempotencyKey: "one" }),
    { code: "FORBIDDEN" },
  );
  assert.equal(called, false);
});
test("media URLs stay on test origin and require signed Mux thumbnails", () => {
  for (const path of [
    "//evil.invalid/image",
    "/../private",
    "/a\\b",
    "https://evil.invalid/image",
  ])
    assert.equal(localPath(path), null);
  assert.equal(
    siteImage("https://tngo.tv/api/news/images/a"),
    "https://tngotv.com/api/news/images/a",
  );
  assert.equal(siteImage("https://image.mux.com/a/thumbnail.jpg"), null);
  assert.equal(
    siteImage("https://image.mux.com/a/thumbnail.jpg?token=signed"),
    "https://image.mux.com/a/thumbnail.jpg?token=signed",
  );
});
test("playback rejects unsigned and deceptive provider URLs", () => {
  for (const manifestUrl of [
    "https://stream.mux.com/a.m3u8",
    "https://stream.mux.com.evil.invalid/a.m3u8?token=x",
    "https://customer-evil.invalid/a/manifest/video.m3u8",
    "http://stream.mux.com/a.m3u8?token=x",
  ])
    assert.throws(() => parseManifest({ kind: "stream_hls", manifestUrl }));
  assert.equal(
    parseManifest({
      kind: "stream_hls",
      manifestUrl: "https://stream.mux.com/a.m3u8?token=signed",
    }),
    "https://stream.mux.com/a.m3u8?token=signed",
  );
});
test("test and demo records never enter public app rows", () => {
  assert.deepEqual(
    parseChannels({ channels: [{ slug: "tngo-test", name: "TNGO Test" }] }),
    [],
  );
  assert.deepEqual(
    parseCourses({
      courses: [
        {
          id: 1,
          slug: "test-course",
          title: "TNGO Test",
          channel: "firearms-101",
          accessModel: "free",
        },
      ],
    }),
    [],
  );
  assert.deepEqual(
    parseNews([{ slug: "demo", headline: "Demo", series: "sport" }]),
    [],
  );
  assert.deepEqual(
    parseBrand({
      slug: "hardy-rifles",
      name: "Hardy Rifles",
      films: [],
      stories: [],
      flares: [],
    }).films,
    [],
  );
});
test("invalid or unavailable course data is not replaced with courses or prices", () => {
  assert.deepEqual(parseCourses({ courses: [] }), []);
  assert.throws(() => parseCourses({ configured: false }));
  assert.throws(() => parseNews({ articles: [] }));
});
