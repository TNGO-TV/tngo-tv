import { transpileFixture } from "../../tests/support/fixture-logger.mjs";
/** Isolated SSR banner regression. Neutral geometry probes are never published or
 * captured; screenshots show only the repository's authentic POF logo fallback. */
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
const source = await readFile("app/channels/channel-page.tsx", "utf8");
const ast = ts.createSourceFile("channel-page.tsx", source, ts.ScriptTarget.Latest, true);
const body = ast.statements
  .filter((n) => !ts.isImportDeclaration(n))
  .map((n) => n.getFullText(ast))
  .join("\n");
globalThis.__bannerDeps = {
  React,
  ChannelRow: () => null,
  ChannelFlares: () => null,
  ChannelPlay: () => null,
  BrandFollow: () =>
    React.createElement("button", { className: "channelButton channelButtonSecondary" }, "Follow"),
};
const js = transpileFixture(
  `const {React,ChannelRow,ChannelFlares,ChannelPlay,BrandFollow}=globalThis.__bannerDeps;\n${body}`,
  {
    fileName: "channel-page.tsx",
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.React,
    },
  },
).outputText;
const { ChannelPage } = await import(
  `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`
);
delete globalThis.__bannerDeps;
const css =
  (await readFile("app/globals.css", "utf8")) +
  "\n" +
  (await readFile("app/channels/channel-page.css", "utf8"));
const logo = "/brands/logos/pof-240.webp";
const media = (shape) => ({
  id: shape,
  title: "",
  image: `/probe/${shape}.svg`,
  srcSet: `/probe/${shape}.svg ${shape === "landscape" ? 1920 : 1080}w`,
  width: shape === "landscape" ? 1920 : 1080,
  height: shape === "landscape" ? 1080 : 1920,
});
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (url.pathname === "/") {
    const html = renderToStaticMarkup(
      React.createElement(ChannelPage, {
        slug: "pof-usa",
        name: "POF USA",
        logo: url.searchParams.get("logo") === "1" ? logo : undefined,
        banner: url.searchParams.get("landscape") === "1" ? media("landscape") : undefined,
        phoneBanner: url.searchParams.get("portrait") === "1" ? media("portrait") : undefined,
        films: [],
        stories: [],
        flares: [],
        links: [],
      }),
    );
    res.setHeader("content-type", "text/html");
    res.end(`<style>${css}body{margin:0}</style>${html}`);
    return;
  }
  if (/^\/probe\/(landscape|portrait)\.svg$/.test(url.pathname)) {
    const landscape = url.pathname.includes("landscape");
    res.setHeader("content-type", "image/svg+xml");
    res.end(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${landscape ? 1920 : 1080}" height="${landscape ? 1080 : 1920}"><rect width="100%" height="100%" fill="#151816"/></svg>`,
    );
    return;
  }
  try {
    const file = resolve("public", "." + url.pathname);
    assert.ok(file.startsWith(resolve("public") + "/"));
    res.setHeader("content-type", file.endsWith(".webp") ? "image/webp" : "font/woff2");
    res.end(await readFile(file));
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((r) => server.listen(5198, "127.0.0.1", r));
const { chromium } = await import(
  pathToFileURL(
    process.env.TNGO_PLAYWRIGHT_MODULE ||
      "/opt/codex/cua_node/lib/node_modules/playwright/index.mjs",
  ).href
);
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
});
const evidence = resolve("docs/testing/evidence/BRANDS-20261023/banner-regression");
await mkdir(evidence, { recursive: true });
const results = [];
try {
  for (const landscape of [false, true])
    for (const portrait of [false, true])
      for (const hasLogo of [false, true])
        for (const width of [360, 390, 430, 768, 1024, 1440, 1920]) {
          const context = await browser.newContext({
            viewport: { width, height: 1080 },
            serviceWorkers: "block",
          });
          const page = await context.newPage();
          const requests = [];
          page.on("request", (r) => requests.push(new URL(r.url()).pathname));
          await page.goto(
            `http://127.0.0.1:5198/?landscape=${+landscape}&portrait=${+portrait}&logo=${+hasLogo}`,
            { waitUntil: "networkidle" },
          );
          const phone = width < 768,
            selected = phone
              ? portrait
                ? "portrait"
                : hasLogo
                  ? "logo"
                  : "none"
              : landscape
                ? "landscape"
                : hasLogo
                  ? "logo"
                  : "none";
          const image = page.locator(".channelBannerImage"),
            picture = page.locator(".channelBannerPicture");
          const current = (await image.count())
            ? await image.evaluate((e) => ({
                src: e.currentSrc ? new URL(e.currentSrc).pathname : null,
                w: e.getBoundingClientRect().width,
                h: e.getBoundingClientRect().height,
                x: e.getBoundingClientRect().x,
                y: e.getBoundingClientRect().y,
                visibility: getComputedStyle(e).visibility,
                fit: getComputedStyle(e).objectFit,
              }))
            : null;
          const box = (await picture.count()) ? await picture.boundingBox() : null;
          const banner = await page.locator(".channelBanner").boundingBox();
          const identity = await page.locator(".channelIdentity").boundingBox();
          const identityStyle = await page
            .locator(".channelIdentity")
            .evaluate((e) => getComputedStyle(e).position);
          const expectedHeight = width * (phone ? 16 / 9 : 9 / 16);
          assert.equal(banner.width, width);
          assert.ok(
            Math.abs(banner.height - expectedHeight) < 0.1,
            "all banner states retain the device aspect ratio",
          );
          if (box)
            assert.ok(
              Math.abs(box.height - expectedHeight) < 0.1,
              "fallback picture retains the whole banner height",
            );
          assert.equal(
            identityStyle,
            "absolute",
            "identity remains over the lower banner, including missing media",
          );
          assert.ok(
            identity.y >= banner.y + banner.height / 2 &&
              identity.y + identity.height <= banner.y + banner.height,
          );
          assert.ok(
            Math.abs(banner.y + banner.height - identity.y - identity.height - (phone ? 20 : 64)) <
              0.1,
          );
          if (phone) assert.equal(identity.x - banner.x, 20);

          if (selected === "logo") {
            assert.equal(current.src, logo);
            assert.equal(current.w, phone ? 120 : 240);
            assert.equal(current.h, phone ? 40 : 80);
            assert.ok(Math.abs(current.x + current.w / 2 - box.x - box.width / 2) < 1);
            assert.ok(
              Math.abs(current.y + current.h / 2 - box.y - box.height / 2) < 1,
              "fallback logo is centered even with unmatched source elements",
            );
          } else if (selected !== "none") {
            assert.equal(current.src, `/probe/${selected}.svg`);
            assert.equal(current.w, width);
            assert.ok(
              Math.abs(current.h - width * (phone ? 16 / 9 : 9 / 16)) < 1,
              JSON.stringify({ width, selected, current }),
            );
            assert.ok(Math.abs(box.height - current.h) < 1);
          } else assert.ok(!current || current.visibility === "hidden");
          assert.equal(
            requests.includes("/probe/landscape.svg"),
            !phone && landscape,
            "no landscape download on phones",
          );
          assert.equal(
            requests.includes("/probe/portrait.svg"),
            phone && portrait,
            "no portrait download on larger screens",
          );
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
          let screenshot;
          if (selected === "logo" && [390, 1440, 1920].includes(width)) {
            screenshot = `landscape-${+landscape}-portrait-${+portrait}-${width}.png`;
            await page.screenshot({ path: resolve(evidence, screenshot), fullPage: true });
          }
          results.push({
            landscape,
            portrait,
            logo: hasLogo,
            width,
            selected,
            current,
            banner,
            identity,
            identityPosition: identityStyle,
            expectedBannerHeight: expectedHeight,
            picture: box,
            mediaRequests: requests.filter((p) => p.startsWith("/probe/")),
            screenshot,
          });
          await context.close();
        }
  await writeFile(
    resolve(evidence, "viewport-results.json"),
    JSON.stringify(
      {
        scope:
          "Isolated SSR ChannelPage banner; neutral geometry probes only, never public media. Screenshots contain authentic repository logo only. No populated Figma/provider acceptance.",
        checks: results,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(`Passed ${results.length} viewport/media combinations.`);
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}
