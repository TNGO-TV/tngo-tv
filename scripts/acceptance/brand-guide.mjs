import { withFixtureLogger, fixtureLoggerPlugin } from "../../tests/support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { resolve } from "node:path";
const root = process.cwd(),
  scratch = resolve(root, ".sites-runtime/brand-guide"),
  evidence = resolve(root, process.argv[2] || "docs/testing/evidence/BRAND-GUIDE");
const origin = "http://127.0.0.1:5197";
const fontPaths = [
  "/fonts/PlusJakartaSans-Variable.ttf",
  "/fonts/PlusJakartaSans-Italic-Variable.ttf",
];
const styles = [
  "app/globals.css",
  "app/legal/legal.css",
  "app/v11.css",
  "app/broadcast.css",
  "app/brand-typography.css",
  "app/manufacturers/brand-channel-standard.css",
  "app/brand-channel-guide/setup-guide.css",
];
const domainSource = await readFile(resolve(root, "lib/domain/channel-studio.ts"), "utf8");
const { CHANNEL_ARTWORK_SPECS, channelArtworkTemplatePath } = await import(
  "data:text/javascript;base64," +
    Buffer.from(withFixtureLogger(stripTypeScriptTypes(domainSource))).toString("base64")
);
assert.equal(CHANNEL_ARTWORK_SPECS.length, 9);
const templates = new Map(
  await Promise.all(
    CHANNEL_ARTWORK_SPECS.map(async (spec) => {
      const path = channelArtworkTemplatePath(spec.slot);
      assert.match(path, /^\/studio\/artwork-templates\/[a-z_]+\.svg$/);
      return [
        path,
        {
          spec,
          body: await readFile(resolve(root, "public", "." + path)),
          filename: `tngo-${spec.slot.replaceAll("_", "-")}-template.svg`,
        },
      ];
    }),
  ),
);
assert.equal(templates.size, 9);
await mkdir(scratch, { recursive: true });
await mkdir(evidence, { recursive: true });
await build({
  stdin: {
    contents:
      styles.map((path) => `import './${path}';`).join("\n") +
      `\nimport React from 'react';import{createRoot}from'react-dom/client';import Guide from './app/brand-channel-guide/page';import{PolicyFooter}from'./app/legal/policy-footer';import{AppLifecycle}from'./app/install/app-lifecycle';createRoot(document.getElementById('root')).render(<><Guide/><PolicyFooter/><AppLifecycle/></>);`,
    resolveDir: root,
    loader: "tsx",
  },
  bundle: true,
  format: "esm",
  jsx: "automatic",
  conditions: ["style"],
  external: fontPaths,
  outfile: resolve(scratch, "fixture.js"),
  plugins: [
    fixtureLoggerPlugin,
    {
      name: "guide-fixture",
      setup(b) {
        b.onResolve({ filter: /site-header$/ }, () => ({ path: "header", namespace: "fixture" }));
        b.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "fixture" }));
        b.onLoad({ filter: /.*/, namespace: "fixture" }, (a) => ({
          loader: "tsx",
          resolveDir: root,
          contents:
            a.path === "header"
              ? `export const SiteHeader=()=>null;`
              : `import React from 'react';export default function Link(p){return <a {...p}/>}`,
        }));
      },
    },
  ],
});
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
  headless: true,
  chromiumSandbox: true,
  executablePath: process.env.TNGO_CHROMIUM_EXECUTABLE,
  args: ["--disable-dev-shm-usage"],
  env: { ...process.env, TMPDIR: scratch },
});
const results = [];
try {
  for (const width of [320, 390, 768, 1440]) {
    const context = await browser.newContext({
        viewport: { width, height: 900 },
        acceptDownloads: true,
      }),
      page = await context.newPage(),
      errors = [],
      fontRequests = new Set(),
      templateRequests = [],
      downloads = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url()),
        path = url.pathname;
      if (url.origin !== origin || !["GET", "HEAD"].includes(route.request().method()))
        return route.abort();
      if (path === "/fixture.js")
        return route.fulfill({
          contentType: "text/javascript",
          body: await readFile(resolve(scratch, "fixture.js")),
        });
      if (path === "/style.css")
        return route.fulfill({
          contentType: "text/css; charset=utf-8",
          body: await readFile(resolve(scratch, "fixture.css")),
        });
      if (fontPaths.includes(path)) {
        fontRequests.add(path);
        return route.fulfill({
          contentType: "font/ttf",
          body: await readFile(resolve(root, "public", "." + path)),
        });
      }
      if (templates.has(path)) {
        templateRequests.push(path);
        return route.fulfill({
          contentType: "image/svg+xml; charset=utf-8",
          body: templates.get(path).body,
        });
      }
      if (path === "/brand-channel-guide")
        return route.fulfill({
          contentType: "text/html",
          body: '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;--site-header-height:0px}</style><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/fixture.js"></script>',
        });
      return route.abort();
    });
    await page.goto(origin + "/brand-channel-guide");
    await page.locator("h1").waitFor();
    const fonts = await page.evaluate(async () => {
      const faces = await Promise.all([
        document.fonts.load('400 16px "Plus Jakarta Sans"'),
        document.fonts.load('700 32px "Plus Jakarta Sans"'),
      ]);
      await document.fonts.ready;
      const family = (selector) =>
        getComputedStyle(document.querySelector(selector))
          .fontFamily.split(",")[0]
          .trim()
          .replaceAll('"', "")
          .replaceAll("'", "");
      return {
        loaded: faces.map(
          (group) => group.length > 0 && group.every((face) => face.status === "loaded"),
        ),
        heading: family(".brandSetupGuide h1"),
        sectionHeading: family(".brandSetupGuide h2"),
        body: family(".setupLead"),
        control: family(".setupButton"),
        footer: family(".legalFooter a"),
      };
    });
    assert.deepEqual(fonts.loaded, [true, true]);
    for (const role of ["heading", "sectionHeading", "body", "control", "footer"])
      assert.equal(fonts[role], "Plus Jakarta Sans");
    assert.ok(fontRequests.has("/fonts/PlusJakartaSans-Variable.ttf"));
    assert.ok([...fontRequests].every((path) => fontPaths.includes(path)));
    assert.equal(await page.locator("table").count(), 0);
    assert.equal(await page.locator(".setupAsset").count(), 3);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    const broken = await page
      .locator(".setupNavigation a")
      .evaluateAll((a) => a.filter((x) => !document.getElementById(x.hash.slice(1))).length);
    assert.equal(broken, 0);
    await page.locator(".setupReference summary").click();
    assert.equal(await page.locator(".setupOptionalAsset:visible").count(), 6);
    const links = await page
      .locator('a[href$=".svg"]')
      .evaluateAll((anchors) =>
        anchors.map((a) => ({
          href: a.getAttribute("href"),
          download: a.getAttribute("download"),
          target: a.getAttribute("target"),
        })),
      );
    assert.equal(links.length, 9);
    assert.deepEqual(links.map((link) => link.href).sort(), [...templates.keys()].sort());
    for (const link of links) {
      const template = templates.get(link.href);
      assert.ok(template);
      assert.equal(link.download, template.filename);
      assert.equal(link.target, null);
      const pending = page.waitForEvent("download");
      await page.locator(`a[href="${link.href}"]`).click();
      const download = await pending;
      assert.equal(download.url(), origin + link.href);
      assert.equal(download.suggestedFilename(), template.filename);
      assert.equal(await download.failure(), null);
      const stream = await download.createReadStream();
      assert.ok(stream);
      const chunks = [];
      for await (const chunk of stream) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      assert.deepEqual(
        body,
        template.body,
        `${template.spec.slot}: browser download must preserve template bytes`,
      );
      const canvas = await page.evaluate((svg) => {
        const document = new DOMParser().parseFromString(svg, "image/svg+xml");
        if (document.querySelector("parsererror")) throw Error("Downloaded SVG is invalid XML");
        const root = document.documentElement;
        if (root.localName !== "svg" || root.namespaceURI !== "http://www.w3.org/2000/svg")
          throw Error("Downloaded content is not SVG");
        return {
          width: Number(root.getAttribute("width")),
          height: Number(root.getAttribute("height")),
          viewBox: root.getAttribute("viewBox"),
          guides: [...root.querySelectorAll("rect[stroke-dasharray]")].map((rect) => ({
            x: Number(rect.getAttribute("x")),
            y: Number(rect.getAttribute("y")),
            width: Number(rect.getAttribute("width")),
            height: Number(rect.getAttribute("height")),
          })),
        };
      }, body.toString("utf8"));
      const { spec } = template;
      assert.equal(canvas.width, spec.width);
      assert.equal(canvas.height, spec.height);
      assert.equal(canvas.viewBox, `0 0 ${spec.width} ${spec.height}`);
      const guides = canvas.guides.filter(
        (rect) => rect.width === spec.safeWidth && rect.height === spec.safeHeight,
      );
      assert.equal(guides.length, 1);
      assert.equal(guides[0].x, (spec.width - spec.safeWidth) / 2);
      assert.equal(guides[0].y, (spec.height - spec.safeHeight) / 2);
      downloads.push({
        slot: spec.slot,
        filename: download.suggestedFilename(),
        bytes: body.length,
        width: canvas.width,
        height: canvas.height,
        sourceBytesPreserved: true,
      });
    }
    assert.deepEqual(templateRequests.sort(), [...templates.keys()].sort());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.locator(".setupReference summary").click();
    if (width === 390 || width === 1440)
      await page.screenshot({ path: resolve(evidence, `guide-${width}.png`), fullPage: true });
    const footer = await page.locator(".legalFooter");
    const sizes = await page.evaluate(() => ({
      links: [...document.querySelectorAll(".legalFooter a,.siteFooterHelp a")].map((a) => ({
        font: parseFloat(getComputedStyle(a).fontSize),
        height: a.getBoundingClientRect().height,
        color: getComputedStyle(a).color,
      })),
      body: parseFloat(
        getComputedStyle(document.querySelector(".setupSectionHeading>p:not(.setupEyebrow)"))
          .fontSize,
      ),
    }));
    assert.equal(sizes.links.length, 7);
    assert.ok(sizes.links.every((a) => a.font === 13 && a.font < sizes.body && a.height >= 32));
    assert.equal(await footer.locator("a").count(), 6);
    await page.keyboard.press("Tab");
    await footer.locator("a").first().focus();
    assert.equal(
      await footer
        .locator("a")
        .first()
        .evaluate((a) => getComputedStyle(a).outlineStyle),
      "solid",
    );
    await footer.scrollIntoViewIfNeeded();
    await page.screenshot({ path: resolve(evidence, `footer-${width}.png`) });
    assert.deepEqual(errors, []);
    results.push({
      width,
      noTables: true,
      requiredCards: 3,
      optionalCards: 6,
      fonts,
      downloads,
      templateDownloads: 9,
      sectionLinks: true,
      noOverflow: true,
      footer: sizes,
    });
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(
    resolve(evidence, "browser.json"),
    JSON.stringify(
      {
        scope:
          "Actual guide, bundled global CSS, approved local fonts, nine real browser SVG downloads per viewport, policy footer and app lifecycle; isolated header/link and exact local asset routes; no production requests",
        results,
      },
      null,
      2,
    ) + "\n",
  );
}
console.log(JSON.stringify({ passed: true, checks: results.length }));
