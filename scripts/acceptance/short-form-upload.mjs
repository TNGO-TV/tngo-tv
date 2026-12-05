import { fixtureLoggerPlugin } from "../../tests/support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const root = process.cwd(),
  scratch = resolve(root, ".sites-runtime/short-form-upload"),
  evidence = resolve(root, "docs/testing/evidence/SHORT-FORM/upload");
await mkdir(scratch, { recursive: true });
await mkdir(evidence, { recursive: true });
await build({
  stdin: {
    contents: `import React from 'react';import{createRoot}from'react-dom/client';import Uploader from './app/brand-studio/brand-media-uploader';createRoot(document.getElementById('root')).render(<main className="brandStudio"><Uploader channel={{id:'fixture',slug:'fixture',name:'Fixture brand',role:'owner'}} disclosure="Fixture only" isOwner onComplete={()=>{}}/></main>);`,
    resolveDir: root,
    loader: "tsx",
  },
  bundle: true,
  format: "esm",
  jsx: "automatic",
  outfile: resolve(scratch, "fixture.js"),
  plugins: [
    fixtureLoggerPlugin,
    {
      name: "isolated-upload-boundary",
      setup(build) {
        build.onResolve({ filter: /lib\/client\/stream-upload-pipeline$/ }, () => ({
          path: "upload-fixture",
          namespace: "fixture",
        }));
        build.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          contents: `export function titleFromVideoFilename(name){return name.replace(/\\.mp4$/,'')};export async function uploadDirectStreamQueue(queue){window.fixtureUploads.push(queue.map(item=>item.metadata));return queue.map((item,index)=>({ok:false,index,fileName:item.file.name,error:'Fixture stopped before transfer'}))}`,
          loader: "js",
        }));
      },
    },
  ],
});
const css = (
  await Promise.all(
    ["app/globals.css", "app/brand-studio/studio-tools.css", "app/brand-typography.css"].map((p) =>
      readFile(resolve(root, p), "utf8"),
    ),
  )
).join("\n");
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
    env: { ...process.env, TMPDIR: scratch },
  }),
  results = [];
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } }),
      page = await context.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => {
      window.fixtureUploads = [];
      window.fixtureMetadata = { width: 1920, height: 1080, duration: 60 };
      for (const [property, key] of [
        ["videoWidth", "width"],
        ["videoHeight", "height"],
        ["duration", "duration"],
      ])
        Object.defineProperty(HTMLVideoElement.prototype, property, {
          configurable: true,
          get() {
            return window.fixtureMetadata[key];
          },
        });
      Object.defineProperty(HTMLVideoElement.prototype, "src", {
        configurable: true,
        set() {
          setTimeout(() => this.dispatchEvent(new Event("loadedmetadata")), 0);
        },
      });
      HTMLMediaElement.prototype.load = function () {};
    });
    await context.route("**/*", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith("/stream-uploads")) return route.fulfill({ json: { uploads: [] } });
      if (path === "/fixture.js")
        return route.fulfill({
          contentType: "text/javascript",
          body: await readFile(resolve(scratch, "fixture.js")),
        });
      if (path === "/style.css") return route.fulfill({ contentType: "text/css", body: css });
      if (path === "/fixture")
        return route.fulfill({
          contentType: "text/html",
          body: '<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/fixture.js"></script>',
        });
      return route.abort();
    });
    await page.goto("http://127.0.0.1:5199/fixture");
    await page.getByRole("combobox", { name: /Upload format/ }).selectOption("short_form");
    for (const [name, metadata, accepted] of [
      ["landscape", { width: 1920, height: 1080, duration: 60 }, false],
      ["overlength", { width: 1080, height: 1920, duration: 181 }, false],
      ["portrait", { width: 1080, height: 1920, duration: 180 }, true],
    ]) {
      await page.evaluate((value) => {
        window.fixtureMetadata = value;
      }, metadata);
      await page
        .locator("input[type=file]")
        .setInputFiles({
          name: name + ".mp4",
          mimeType: "video/mp4",
          buffer: Buffer.from("isolated metadata fixture"),
        });
      await page.getByRole("button", { name: "Upload one private film", exact: true }).click();
      if (accepted) {
        await page.getByText("Fixture stopped before transfer", { exact: true }).waitFor();
        const uploads = await page.evaluate(() => window.fixtureUploads);
        assert.equal(uploads.length, 1);
        assert.equal(uploads[0][0].width, 1080);
        assert.equal(uploads[0][0].height, 1920);
        assert.equal(uploads[0][0].durationSeconds, 180);
      } else {
        await page
          .getByRole("alert")
          .filter({ hasText: "9:16 portrait and no longer than 3 minutes" })
          .waitFor();
        assert.equal(await page.evaluate(() => window.fixtureUploads.length), 0);
      }
    }
    assert.deepEqual(errors, []);
    await page.screenshot({ path: resolve(evidence, `upload-${width}.png`), fullPage: true });
    results.push({
      width,
      landscapeBlockedBeforeTransfer: true,
      over180SecondsBlockedBeforeTransfer: true,
      valid180SecondPortraitReachesPrivatePipeline: true,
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
          "Actual uploader UI with explicitly mocked local metadata and transfer function. Tests client guidance only; no upload/provider/network mutation. Server trusted-metadata validation is tested separately.",
        results,
      },
      null,
      2,
    ) + "\n",
  );
}
console.log(JSON.stringify({ passed: true, results }));
