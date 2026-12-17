import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

const seo = await load(
  "lib/domain/video-structured-data.ts",
  await load("lib/domain/safe-json-ld.ts"),
);
const film = {
  id: "film_1",
  title: "Long range </script> basics",
  description: "",
  channelName: "POF USA",
  channelSlug: "pof-usa",
  thumbnailPath: "/api/v1/watch/film_1/thumbnail?v=abc",
  publishedAt: "2026-12-01 10:00:00",
  durationMs: 3_723_000,
};

test("film pages describe their video to search engines without exposing the media", () => {
  const data = seo.videoObjectJsonLd(film);
  assert.equal(data["@type"], "VideoObject");
  assert.equal(data.uploadDate, "2026-12-01T10:00:00.000Z", "database times are UTC");
  assert.equal(data.duration, "PT1H2M3S");
  assert.deepEqual(data.thumbnailUrl, ["https://tngo.tv/api/v1/watch/film_1/thumbnail?v=abc"]);
  assert.equal(data.url, "https://tngo.tv/watch/films/film_1");
  assert.equal(data.author.url, "https://tngo.tv/brands/pof-usa");
  assert.equal(data.isFamilyFriendly, false);
  assert.match(data.description, /POF USA on TNGO TV/);
  for (const key of ["contentUrl", "embedUrl"]) assert.equal(key in data, false, key);
  assert.doesNotMatch(seo.jsonLdText(data), /<\/script>/i, "text cannot close its script");
  assert.equal(seo.isoDuration(45_000), "PT45S");
  assert.equal(seo.isoDuration(0), "PT0S");
  // Required properties missing: no markup rather than an invalid VideoObject.
  assert.equal(seo.videoObjectJsonLd({ ...film, thumbnailPath: undefined }), null);
  assert.equal(seo.videoObjectJsonLd({ ...film, publishedAt: "not a date" }), null);
  assert.equal(
    seo.videoObjectJsonLd({ ...film, channelPath: "/creators/jane" }).author.url,
    "https://tngo.tv/creators/jane",
  );
});

test("the film page carries the structured data", async () => {
  const page = await readFile("app/watch/films/[itemId]/page.tsx", "utf8");
  assert.equal(page.match(/\{structuredData\}/g)?.length, 1);
  assert.match(page, /type="application\/ld\+json"/);
});
