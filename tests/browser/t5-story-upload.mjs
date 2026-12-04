import { launchBrowser } from "../support/browser.mjs";
// Real StoryComposer -> canvas/MediaRecorder -> server WebM sanitizer. API calls stay local fixtures.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { load } from "../helpers/studios-fixture.mjs";
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE ?? "playwright");
const browser = await launchBrowser(chromium, {
  args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"],
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  await page.addInitScript(() => sessionStorage.setItem("tngo-age-confirmed", "yes"));
  let upload;
  await page.route("**/api/social/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/social/me")
      return route.fulfill({
        json: {
          profile: { id: "viewer", name: "", type: "viewer", privacy: "public", onboarded: 1 },
          channels: [],
        },
      });
    if (path === "/api/social/stories" && route.request().method() === "POST") {
      upload = route.request().postDataBuffer();
      return route.fulfill({ json: { id: "local-story", status: "processing" } });
    }
    return route.fulfill({ json: { warnings: [], items: [] } });
  });
  await page.goto(
    (process.env.TNGO_BROWSER_ORIGIN ?? "http://127.0.0.1:4185") + "/social/stories/create",
    { waitUntil: "networkidle", timeout: 120000 },
  );
  const encode = async (width, height) =>
    Buffer.from(
      await page.evaluate(
        async ({ width, height }) => {
          const c = document.createElement("canvas");
          c.width = width;
          c.height = height;
          const x = c.getContext("2d"),
            stream = c.captureStream(10),
            chunks = [],
            recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8" });
          const done = new Promise((resolve) => {
            recorder.ondataavailable = (e) => chunks.push(e.data);
            recorder.onstop = async () => {
              let raw = "";
              for (const b of new Uint8Array(await new Blob(chunks).arrayBuffer()))
                raw += String.fromCharCode(b);
              resolve(btoa(raw));
            };
          });
          recorder.start();
          const timer = setInterval(() => {
            x.fillStyle = "#151816";
            x.fillRect(0, 0, width, height);
          }, 50);
          await new Promise((r) => setTimeout(r, 1500));
          recorder.stop();
          clearInterval(timer);
          const result = await done;
          stream.getTracks().forEach((t) => t.stop());
          return result;
        },
        { width, height },
      ),
      "base64",
    );
  const input = page.locator("input[type=file]");
  await input.setInputFiles({
    name: "local-video.webm",
    mimeType: "video/webm",
    buffer: await encode(160, 90),
  });
  await page.getByRole("alert").filter({ hasText: "Stories must be 9:16" }).waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Save draft", exact: true }).isDisabled(),
    true,
  );
  await input.setInputFiles({
    name: "local-video.webm",
    mimeType: "video/webm",
    buffer: await encode(90, 160),
  });
  await page.waitForFunction(() => {
    const b = [...document.querySelectorAll("button")].find((b) => b.textContent === "Save draft");
    return b && !b.disabled;
  });
  const end = page.getByLabel("End", { exact: true });
  await end.waitFor();
  await page.waitForFunction(() =>
    [...document.querySelectorAll("label")].some(
      (label) =>
        label.firstChild?.textContent === "End" && Number(label.querySelector("input")?.max) > 1,
    ),
  );
  assert.ok(Number(await end.getAttribute("max")) > 1);
  await end.fill("1");
  await end.dispatchEvent("change");
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  try {
    await page
      .getByRole("button", { name: "Check processing", exact: true })
      .waitFor({ timeout: 20000 });
  } catch (error) {
    console.error(
      JSON.stringify({
        alerts: await page.getByRole("alert").allTextContents(),
        uploadBytes: upload?.length ?? 0,
        video: await page
          .locator("video")
          .evaluate((v) => ({
            time: v.currentTime,
            duration: v.duration,
            ended: v.ended,
            readyState: v.readyState,
            paused: v.paused,
          })),
      }),
    );
    throw error;
  }
  assert.ok(upload?.length > 20);
  const domain = await load("lib/domain/social.ts"),
    { sanitiseStoryWebm } = await load("lib/domain/social-webm.ts", domain);
  assert.ok(sanitiseStoryWebm(upload).length > 20);
  await writeFile(
    "docs/testing/evidence/T5-A/story-upload-results.json",
    JSON.stringify(
      {
        wrongShapeRejected: true,
        noAutomaticLandscapeCrop: true,
        portraitRecordedAndUploaded: true,
        webmDurationRecoveredForTrim: true,
        serverSanitizerAccepts: true,
        cameraAllowedByDocumentPolicy: await page.evaluate(
          () =>
            document.permissionsPolicy?.allowsFeature("camera") ??
            document.featurePolicy?.allowsFeature("camera") ??
            null,
        ),
        boundary:
          "Actual local StoryComposer with Chromium-encoded files; upload API intercepted and actual WebM sanitizer applied separately. Camera capture remains blocked by shared document policy.",
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
