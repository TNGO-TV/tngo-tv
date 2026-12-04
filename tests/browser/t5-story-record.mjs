import { launchBrowser } from "../support/browser.mjs";
import { fixtureLoggerPlugin } from "../support/fixture-logger.mjs";
// Actual StoryComposer and native Chromium MediaRecorder, using a local fake camera/audio source.
// This fixture omits the shared Permissions Policy to isolate recording; the real app policy is tested separately.
import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import assert from "node:assert/strict";
import { load } from "../helpers/studios-fixture.mjs";
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE ?? "playwright");
const camera = process.cwd() + "/.sites-runtime/story-camera.y4m";
await writeFile(
  camera,
  Buffer.concat([
    Buffer.from("YUV4MPEG2 W90 H160 F30:1 Ip A1:1 C420jpeg\nFRAME\n"),
    Buffer.alloc((90 * 160 * 3) / 2, 128),
  ]),
);
const built = await build({
  stdin: {
    loader: "tsx",
    resolveDir: process.cwd(),
    contents:
      "import React from 'react';import {createRoot} from 'react-dom/client';import {StoryComposer} from './app/social/story-composer.tsx';createRoot(document.getElementById('root')).render(<div className='socialShell'><main className='socialMain'><StoryComposer/></main></div>);",
  },
  bundle: true,
  write: false,
  format: "esm",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"development"' },
  plugins: [
    fixtureLoggerPlugin,
    {
      name: "local-link",
      setup(b) {
        b.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "local-link" }));
        b.onLoad({ filter: /.*/, namespace: "local-link" }, () => ({
          contents:
            "import{createElement}from'react';export default function Link({href,children,...props}){return createElement('a',{...props,href},children);}",
          loader: "js",
          resolveDir: process.cwd(),
        }));
      },
    },
  ],
});
let upload;
const css =
  (await readFile("app/globals.css", "utf8")).replace('@import "tailwindcss";', "") +
  (await readFile("app/social/social.css", "utf8"));
const server = createServer(async (req, res) => {
  if (req.url === "/bundle.js") {
    res.setHeader("content-type", "text/javascript");
    res.end(built.outputFiles[0].text);
    return;
  }
  if (req.url === "/style.css") {
    res.setHeader("content-type", "text/css");
    res.end(css);
    return;
  }
  if (req.url === "/api/social/stories" && req.method === "POST") {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    upload = Buffer.concat(chunks);
    res.setHeader("content-type", "application/json");
    res.end('{"id":"local-story","status":"processing"}');
    return;
  }
  res.setHeader("content-type", "text/html");
  res.end(
    '<html><head><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>',
  );
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await launchBrowser(chromium, {
  args: [
    "--no-sandbox",
    "--autoplay-policy=no-user-gesture-required",
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--use-file-for-fake-video-capture=" + camera,
  ],
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.getByRole("button", { name: "Record in app", exact: true }).click();
  await page.waitForFunction(() => {
    const v = document.querySelector("video");
    return v?.videoWidth && v.videoWidth * 16 === v.videoHeight * 9;
  });
  await page.evaluate(() => {
    window.previousCamera = document.querySelector("video").srcObject.getVideoTracks()[0].id;
  });
  await page.getByRole("button", { name: "Record in app", exact: true }).click();
  await page.waitForFunction(() => {
    const v = document.querySelector("video");
    return v.srcObject.getVideoTracks()[0].id !== window.previousCamera && v.readyState >= 2;
  });
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await page.getByRole("button", { name: "Stop recording", exact: true }).waitFor();
  await page.waitForTimeout(1300);
  await page.getByRole("button", { name: "Stop recording", exact: true }).click();
  await page
    .getByRole("button", { name: "Check processing", exact: true })
    .waitFor({ timeout: 20000 });
  assert.ok(upload?.length > 20);
  const domain = await load("lib/domain/social.ts"),
    { sanitiseStoryWebm } = await load("lib/domain/social-webm.ts", domain),
    clean = sanitiseStoryWebm(upload);
  const dimensions = await page.evaluate(async (encoded) => {
    const v = document.createElement("video");
    v.muted = true;
    v.src = URL.createObjectURL(
      new Blob([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))], { type: "video/webm" }),
    );
    await v.play();
    const result = { width: v.videoWidth, height: v.videoHeight };
    v.pause();
    URL.revokeObjectURL(v.src);
    return result;
  }, Buffer.from(clean).toString("base64"));
  assert.deepEqual(dimensions, { width: 720, height: 1280 });
  await page.reload();
  await page.getByRole("button", { name: "Record in app", exact: true }).click();
  await page.waitForFunction(() => {
    const v = document.querySelector("video");
    return v?.videoWidth && v.readyState >= 2;
  });
  await page.clock.install();
  await page.getByRole("button", { name: "Record", exact: true }).evaluate((b) => b.click());
  await page.getByRole("button", { name: "Stop recording", exact: true }).waitFor();
  await page.waitForTimeout(2000);
  await page.evaluate(() => {
    window.requestAnimationFrame = () => 0;
  });
  await page.clock.runFor(61000);
  await page
    .getByRole("button", { name: "Check processing", exact: true })
    .waitFor({ timeout: 20000 });
  assert.ok(sanitiseStoryWebm(upload).length > 20);
  await writeFile(
    "docs/testing/evidence/T5-A/story-record-results.json",
    JSON.stringify(
      {
        manualStopBeforeAutomaticLimit: true,
        cameraRetakeRebindsStream: true,
        clockControlledDeadlineWithoutAnimationFrames: true,
        nativePortraitRecording: true,
        serverSanitizerAccepts: true,
        nativeDecode: true,
        ...dimensions,
        boundary:
          "Actual StoryComposer with fake local camera/audio and intercepted upload; fixture omits shared Permissions Policy. Real application camera remains blocked by the shared policy until T6 changes it. No provider calls or real camera access.",
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}
