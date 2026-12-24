import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./support/page-fixture.mjs";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("D1: /watch renders Studio-featured hero, Sport Shooting latest, Followed/Newest Additions, and Academy Trailers & Free lessons", async () => {
  const Link = ({ children, prefetch: _prefetch, ...props }) =>
    React.createElement("a", props, children);
  const time = await load("lib/domain/running-time.ts");
  const watchRows = await load("app/watch/watch-ui.tsx", { ...time, Link });
  const { default: WatchPage } = await load("app/watch/page.tsx", {
    Link,
    AgeGateBoundary: () => null,
    WatchShell: ({ children }) => React.createElement("div", null, children),
    ...time,
    ...watchRows,
    watchCatalogue: async () => ({
      channelSlug: null,
      failed: false,
      featuredMediaId: "film_featured",
      followedSlugs: ["pof-usa"],
      academyFreeVideos: [
        {
          id: "lesson_1",
          title: "Zeroing Basics Trailer",
          courseTitle: "Precision Rifle 101",
          courseSlug: "precision-rifle-101",
          durationSeconds: 95,
        },
      ],
      films: [
        {
          id: "film_sport",
          title: "PRS National Match Highlights",
          channelSlug: "mdt",
          channelName: "MDT",
          channelPath: "/brands/mdt",
          thumbnailPath: "/api/v1/watch/film_sport/thumbnail",
          shortForm: false,
          description: "Competition recap",
        },
        {
          id: "film_featured",
          title: "Studio Picked Hero Film",
          channelSlug: "pof-usa",
          channelName: "POF USA",
          channelPath: "/brands/pof-usa",
          thumbnailPath: "/api/v1/watch/film_featured/thumbnail",
          shortForm: false,
          description: "Chosen by Studio",
        },
      ],
    }),
  });

  const html = renderToStaticMarkup(await WatchPage({ searchParams: Promise.resolve({}) }));
  assert.match(html, /<h1[^>]*>Studio Picked Hero Film<\/h1>/);
  assert.match(html, /Sport Shooting latest/);
  assert.match(html, /Newest additions from accounts followed/);
  assert.match(html, /Newest Additions/);
  assert.match(html, /Academy Trailers &amp; Free lessons/);
  assert.match(html, /Zeroing Basics Trailer/);

  // Verify section order: Sport Shooting -> Followed -> Newest Additions -> Academy
  assert.ok(
    html.indexOf("Sport Shooting latest") < html.indexOf("Newest additions from accounts followed"),
  );
  assert.ok(
    html.indexOf("Newest additions from accounts followed") < html.indexOf("Newest Additions"),
  );
  assert.ok(html.indexOf("Newest Additions") < html.indexOf("Academy Trailers &amp; Free lessons"));
});

test("D1: Studio exposes Watch featured film picker backed by /api/studio/watch-featured", () => {
  const studioPage = read("app/studio/page.tsx");
  assert.match(studioPage, /\/api\/studio\/watch-featured/);
  assert.match(studioPage, /Featured Watch film/);

  const api = read("app/api/studio/watch-featured/route.ts");
  assert.match(api, /requireStudioOwner/);
  assert.match(api, /setWatchFeaturedMediaId/);
});
