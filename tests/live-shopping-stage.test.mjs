import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { mediaShape, visibleHomeMedia } from "../lib/domain/home-editorial.ts";

const root = path.resolve(import.meta.dirname, "..");

async function loadComponent(file, deps = {}) {
  const source = fs.readFileSync(path.join(root, file), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(ast))
    .join("\n");
  const key = `__live_shopping_stage_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = {
    React,
    useCallback: React.useCallback,
    useEffect: React.useEffect,
    useState: React.useState,
    ...deps,
  };
  const js = ts.transpileModule(
    `const {${Object.keys(globalThis[key]).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      fileName: file,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}

test("live-shopping-explainer slot uses 16:9 ratio and passes visibleHomeMedia", () => {
  assert.equal(mediaShape("live-shopping-explainer"), 16 / 9);
  const visible = visibleHomeMedia([
    {
      slot: "live-shopping-explainer",
      muxPlaybackId: null,
      image: "/homepage/live-shopping-explainer.mp4",
      width: 1920,
      height: 1080,
      title: "TNGO Live Shopping powered by Zin.Zan",
      alt: "TNGO Live Shopping explainer film",
      href: "",
      published: 1,
    },
  ]);
  assert.equal(visible.length, 1);
  assert.equal(visible[0].slot, "live-shopping-explainer");
});

test("live-shopping-explainer is wired into the Studio slots allowlist and HomepageSlotsPanel", () => {
  const slotsRoute = fs.readFileSync(
    path.join(root, "app/api/studio/homepage/slots/route.ts"),
    "utf8",
  );
  const slotsPanel = fs.readFileSync(
    path.join(root, "app/studio/homepage/homepage-slots-panel.tsx"),
    "utf8",
  );
  assert.match(slotsRoute, /"live-shopping-explainer"/);
  assert.match(
    slotsPanel,
    /slot:\s*"live-shopping-explainer"[\s\S]*?label:\s*"Live Shopping — Zin\.Zan Explainer Video"[\s\S]*?ratio:\s*"16:9"[\s\S]*?acceptsVideo:\s*true/,
  );
});

test("live-shopping.css enforces uncropped 16:9 viewport-aware stage and isolated .liveZinzanBar skin", () => {
  const css = fs.readFileSync(path.join(root, "app/live-shopping/live-shopping.css"), "utf8");

  // Never crop the player with viewport-width height math or aspect-ratio: auto.
  assert.doesNotMatch(css, /height:\s*calc\(\(100vw/);
  assert.doesNotMatch(css, /aspect-ratio:\s*auto/);

  // Preserve 16:9 ratio and contain fit for video and posters.
  assert.match(css, /\.liveStageFrame\s*\{[^}]*aspect-ratio:\s*16\s*\/\s*9/);
  assert.match(css, /--media-object-fit:\s*contain/);
  assert.match(
    css,
    /\.tngoPlayerPoster img:not\(\.tngoPlayerMark\)[^{]*\{[^}]*object-fit:\s*contain/,
  );
  assert.match(css, /\.liveStageMedia\s*\{[^}]*object-fit:\s*contain/);

  // Viewport-height-aware desktop sizing.
  assert.match(css, /100dvh\s*-\s*var\(--site-header-h/);

  // Isolated Zin.Zan player skin bar on cinema black.
  assert.match(css, /\.liveZinzanBar\s*\{[^}]*background:\s*#0e1012/);
  assert.match(css, /\.liveZinzanBar\s*\{[^}]*color:\s*#ffffff/);
  assert.doesNotMatch(css, /\.embedSkin/);
});

test("LiveChannel and /live-shopping remove the brand-channel promo playlist and frame both states in .tv-container with Zin.Zan skin", async () => {
  const channelSource = fs.readFileSync(
    path.join(root, "app/live-shopping/live-channel.tsx"),
    "utf8",
  );
  const pageSource = fs.readFileSync(path.join(root, "app/live-shopping/page.tsx"), "utf8");

  assert.doesNotMatch(channelSource, /\bShoppingChannel\b|\bFilmProducts\b/);
  assert.doesNotMatch(pageSource, /\bliveShoppingFilms\b/);
  assert.match(pageSource, /"live-shopping-explainer"/);
  assert.match(pageSource, /photo-page\.css/);

  const homeEditorial = await import("../lib/domain/home-editorial.ts");
  const liveShoppingDomain = await import("../lib/domain/live-shopping.ts");
  const runningTimeMod = await import("../lib/domain/running-time.ts");
  const { LiveChannel, isDirectVideoUrl } = await loadComponent(
    "app/live-shopping/live-channel.tsx",
    {
      localOrHttps: homeEditorial.localOrHttps,
      showTime: liveShoppingDomain.showTime,
      runningTime: runningTimeMod.runningTime,
      Link: ({ children, prefetch: _prefetch, ...props }) =>
        React.createElement("a", props, children),
      TngoPlayer: ({ title, endpoint, mode }) =>
        React.createElement("div", {
          "data-tngo-player": mode,
          "data-title": title,
          "data-endpoint": endpoint,
        }),
      ShowChat: () => React.createElement("div", { "data-show-chat": "true" }),
      ShowingNow: ({ product }) =>
        React.createElement("div", { "data-showing-now": product.id }, product.name),
      ShowProductCard: ({ product }) =>
        React.createElement("div", { "data-show-product": product.id }, product.name),
      ShowRow: ({ id, title, children }) =>
        React.createElement(
          "section",
          { "data-show-row": id },
          React.createElement("h2", null, title),
          React.createElement("ul", null, children),
        ),
    },
  );

  assert.equal(isDirectVideoUrl("/homepage/explainer.mp4"), true);
  assert.equal(isDirectVideoUrl("https://cdn.tngo.tv/explainer.webm?v=1"), true);
  assert.equal(isDirectVideoUrl("/branding/poster.webp"), false);
  assert.equal(isDirectVideoUrl("javascript:alert(1).mp4"), false);

  const emptyProgramme = { live: null, schedule: [], past: [] };

  // 1) Between shows with no published explainer -> dark Zin.Zan slate + skin bar + white rail + hotspotsSlot.
  const slateHtml = renderToStaticMarkup(
    React.createElement(LiveChannel, {
      programme: emptyProgramme,
      signedIn: false,
      hotspotsSlot: React.createElement("section", { "data-hotspots-slot": "true" }, "Hotspots"),
    }),
  );
  assert.match(slateHtml, /class="liveStage"/);
  assert.match(slateHtml, /class="tv-container"/);
  assert.match(slateHtml, /class="liveZinzanBar"/);
  assert.match(slateHtml, /\/branding\/tngo-icon-96\.webp/);
  assert.match(slateHtml, /\/branding\/zinzan-logo\.webp/);
  assert.match(slateHtml, /powered by/);
  assert.match(slateHtml, /Live Drops · Shoppable Video · Powered by Zin\.Zan/);
  assert.match(slateHtml, /<h1>Live Shopping<\/h1>/);
  assert.match(slateHtml, /href="\/shop"[^>]*>Shop the Store</);
  assert.match(slateHtml, /href="\/brands\/zin-zan"[^>]*>Zin\.Zan Channel</);
  assert.match(slateHtml, /href="\/enquire\?intent=advertising"[^>]*>Run a Brand Show</);
  assert.match(slateHtml, /data-hotspots-slot="true"/);

  // 2) Between shows with direct MP4 explainer video + next scheduled show.
  const videoHtml = renderToStaticMarkup(
    React.createElement(LiveChannel, {
      programme: {
        live: null,
        schedule: [
          {
            id: "show-next",
            title: "Precision Optics Drop",
            brand: "Zin.Zan",
            host: "Dana",
            startsAt: "2027-01-15T18:00:00Z",
            image: "/api/v1/live-shopping/shows/show-next/image",
          },
        ],
        past: [],
      },
      explainer: {
        slot: "live-shopping-explainer",
        muxPlaybackId: null,
        image: "/homepage/zinzan-explainer.mp4",
        width: 1920,
        height: 1080,
        title: "How Live Shopping works",
        alt: "Zin.Zan explainer film",
        href: "",
        published: 1,
      },
      signedIn: false,
    }),
  );
  assert.match(
    videoHtml,
    /<video[^>]*src="\/homepage\/zinzan-explainer\.mp4"[^>]*class="liveStageMedia"/,
  );
  assert.match(videoHtml, /Next live show/);
  assert.match(videoHtml, /Precision Optics Drop/);
  assert.match(videoHtml, /class="liveZinzanBar"/);

  // 3) Live show on air -> TngoPlayer + .tv-container + .liveZinzanBar under the live player.
  const liveHtml = renderToStaticMarkup(
    React.createElement(LiveChannel, {
      programme: {
        live: {
          id: "show-live-1",
          title: "At the Bench Live",
          brand: "POF USA",
          host: "Dana",
          startsAt: "2026-12-24T18:00:00Z",
          image: "/api/v1/live-shopping/shows/show-live-1/image",
          currentProductId: "p1",
          products: [
            {
              id: "p1",
              name: "Match Rifle",
              href: "/shop/match-rifle",
              priceMinor: 199500,
              currency: "USD",
              stock: 4,
              requiresFfl: true,
              image: "/rifle.webp",
              imageAlt: "Match Rifle",
              summary: "Competition rifle",
            },
          ],
          messages: [],
        },
        schedule: [],
        past: [],
      },
      signedIn: true,
    }),
  );
  assert.match(liveHtml, /aria-label="On air now"/);
  assert.match(liveHtml, /class="tv-container"/);
  assert.match(liveHtml, /data-tngo-player="live"/);
  assert.match(liveHtml, /class="liveZinzanBar"/);
  assert.match(liveHtml, /Live drop/);
});
