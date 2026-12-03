import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { mobileBrandRows, mobilePublishedFlares } from "../lib/domain/mobile-catalogue.ts";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("mobile rows keep landscape films, portrait stories and real 4:5 photos", () => {
  const rows = mobileBrandRows([
    {
      id: "official_media_film",
      title: "Range day",
      description: "Public film",
      mediaKind: "video",
      orientation: "landscape",
      shortForm: false,
      playbackStatus: "ready",
      playbackKind: "stream_hls",
      watchPagePath: "/watch/films/official_media_film",
    },
    {
      id: "official_media_story",
      title: "Story",
      description: "Public story",
      mediaKind: "video",
      orientation: "portrait",
      shortForm: true,
      playbackStatus: "ready",
      playbackKind: "stream_hls",
    },
    {
      id: "official_media_draft",
      title: "Draft",
      description: "Not public",
      mediaKind: "video",
      orientation: "landscape",
      playbackStatus: "preparing",
      playbackKind: "stream_hls",
    },
    {
      id: "official_media_photo",
      title: "Photo",
      description: "Four by five",
      mediaKind: "image",
      orientation: "portrait",
      playbackStatus: "ready",
      width: 1080,
      height: 1350,
      localPreviewPath: "/media/flare.jpg",
    },
    {
      id: "official_media_wide",
      title: "Wide still",
      description: "Not a flare",
      mediaKind: "image",
      orientation: "landscape",
      playbackStatus: "ready",
      width: 1920,
      height: 1080,
      localPreviewPath: "/media/wide.jpg",
    },
    {
      id: "official_media_tall",
      title: "Tall still",
      description: "A 9:16 still is not a Story",
      mediaKind: "image",
      orientation: "portrait",
      playbackStatus: "ready",
      width: 1080,
      height: 1920,
      localPreviewPath: "/media/tall.jpg",
    },
    {
      id: "../secret",
      title: "Bad",
      description: "",
      mediaKind: "video",
      orientation: "landscape",
      playbackStatus: "ready",
      playbackKind: "stream_hls",
    },
  ]);
  assert.deepEqual(
    rows.films.map((item) => item.id),
    ["official_media_film"],
  );
  assert.equal(rows.films[0].playbackPath, "/api/mobile/v1/films/official_media_film/playback");
  assert.equal(rows.films[0].watchPath, "/watch/films/official_media_film");
  assert.deepEqual(
    rows.stories.map((item) => item.id),
    ["official_media_story"],
  );
  assert.equal(rows.stories[0].orientation, "portrait");
  assert.deepEqual(
    rows.flares.map((item) => [item.id, item.frame, item.imagePath]),
    [["official_media_photo", "4:5", "/media/flare.jpg"]],
  );
  assert.equal(
    rows.stories.some((item) => item.id === "official_media_tall"),
    false,
  );
  assert.equal(JSON.stringify(rows).includes("email"), false);
});

test("published Flares are 4:5 photos and 9:16 pictures stay off the board", () => {
  const flares = mobilePublishedFlares([
    {
      id: "flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      body: "Range day",
      alt: "A rifle on the bench",
      imagePath: "/api/v1/channels/pof-usa/flares/flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/image",
      width: 1080,
      height: 1350,
    },
    {
      id: "flare_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      body: "Too tall",
      alt: "A 9:16 picture",
      imagePath: "/media/tall.jpg",
      width: 1080,
      height: 1920,
    },
    {
      id: "../secret",
      body: "Bad",
      alt: "Bad",
      imagePath: "/secret.jpg",
      width: 1080,
      height: 1350,
    },
  ]);
  assert.deepEqual(
    flares.map((item) => [item.id, item.frame, item.title]),
    [["flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "4:5", "Range day"]],
  );
});

test("a photograph is a flare only at exactly 1080 by 1350", async () => {
  const { isFourByFive } = await import("../lib/domain/mobile-catalogue.ts");
  assert.equal(isFourByFive({ width: 1080, height: 1350 }), true);
  assert.equal(isFourByFive({ width: 1079, height: 1350 }), false);
  assert.equal(isFourByFive({ width: 1920, height: 1080 }), false);
  assert.equal(isFourByFive({ aspectRatio: "4:5" }), false);
  assert.equal(isFourByFive({ width: 2160, height: 2700 }), false);
});

test("mobile playback reuses the official signed route", async () => {
  const source = await read("../app/api/mobile/v1/films/[filmId]/playback/route.ts");
  assert.match(source, /official-channel-media\/\[itemId\]\/playback\/route/);
  assert.match(source, /officialPlayback/);
  assert.doesNotMatch(source, /rights_confirmed\s*=\s*1/);
});

test("the phone consumes the server row contract without changing media shapes", async () => {
  const { parseBrand } = await import("../mobile/src/catalogue.ts");
  const rows = mobileBrandRows([
    {
      id: "official_media_film",
      title: "Range day",
      description: "",
      mediaKind: "video",
      orientation: "landscape",
      shortForm: false,
      playbackStatus: "ready",
      playbackKind: "stream_hls",
    },
    {
      id: "official_media_story",
      title: "Behind the scenes",
      description: "",
      mediaKind: "video",
      orientation: "portrait",
      shortForm: true,
      playbackStatus: "ready",
      playbackKind: "stream_hls",
    },
  ]);
  const flares = mobilePublishedFlares([
    {
      id: "flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      body: "Range day",
      alt: "On the range",
      imagePath: "/api/v1/channels/pof-usa/flares/flare_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/image",
      width: 1080,
      height: 1350,
    },
  ]);
  const page = parseBrand({ slug: "pof-usa", name: "POF USA", ...rows, flares });
  assert.deepEqual(
    page.films.map((f) => [f.id, f.row, f.orientation]),
    [["official_media_film", "films", "landscape"]],
  );
  assert.deepEqual(
    page.stories.map((f) => [f.id, f.row, f.orientation]),
    [["official_media_story", "stories", "portrait"]],
  );
  assert.equal(page.flares[0].frame, "4:5");
  assert.equal(page.flares[0].imagePath, flares[0].imagePath);
  assert.deepEqual(
    parseBrand({ slug: "pof-usa", name: "POF USA", films: [], stories: [], flares: [] }).films,
    [],
  );
});

test("the phone build uses tngo.tv only and the G mark", async () => {
  const [app, eas, readme] = await Promise.all([
    read("../mobile/app.json"),
    read("../mobile/eas.json"),
    read("../mobile/README.md"),
  ]);
  assert.match(app, /"name": "TNGO"/);
  assert.match(app, /"icon": "\.\/assets\/icon\.png"/);
  // Owner order (27 Oct): tngo.tv is the only site; the app has no separate site mode.
  assert.match(eas, /"EXPO_PUBLIC_TNGO_API_ORIGIN": "https:\/\/tngo\.tv"/);
  for (const [, host] of (app + eas).matchAll(/https:\/\/([a-z0-9.-]+)/g))
    assert.equal(host, "tngo.tv");
  assert.doesNotMatch(app + eas, /"dataMode"/);
  assert.match(readme, /https:\/\/tngo\.tv/);
});
