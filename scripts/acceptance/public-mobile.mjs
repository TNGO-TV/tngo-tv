// Real public components and styles; intercepted catalogue/enquiry fixtures only.
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const harness = resolve(root, ".sites-runtime/public-mobile");
const output = process.argv[2] || "/tmp/tngo-public-mobile.json";
await mkdir(harness, { recursive: true });
await writeFile(
  resolve(harness, "index.html"),
  '<meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module" src="/main.tsx"></script>',
);
await writeFile(
  resolve(harness, "main.tsx"),
  `import React from 'react';import {createRoot} from 'react-dom/client';import '../../app/globals.css';import '../../app/v11.css';import '../../app/broadcast.css';import '../../app/manufacturers/official-media-library.css';import {OfficialMediaLibrary} from '../../app/manufacturers/official-media-library';import {BrandContactForm} from '../../app/manufacturers/brand-contact-form';createRoot(document.getElementById('root')!).render(<><OfficialMediaLibrary slug="hardy-rifles" brandName="Hardy Rifles" disclosure="Isolated fixture"/><BrandContactForm slug="hardy-rifles" brandName="Hardy Rifles" recipients={[{id:'fixture-sales',label:'Product enquiry'}]} officialContactUrl="https://example.invalid/contact"/></>);`,
);
const server = await createServer({
  configFile: false,
  root: harness,
  publicDir: resolve(root, "public"),
  plugins: [react()],
  server: { host: "127.0.0.1", port: 5198, strictPort: true, fs: { allow: [root] } },
});
let browser;
const results = [];
const errors = [];
let intercepted = 0;
let escapedMutations = 0;
const add = (check, passed, details = {}) => results.push({ check, passed, ...details });
async function geometry(page, selector) {
  return page.locator(selector).evaluate((e) => ({
    client: e.clientWidth,
    scroll: e.scrollWidth,
    width: e.getBoundingClientRect().width,
  }));
}
async function doubleText(page) {
  await page.evaluate(() => {
    const sizes = [...document.querySelectorAll("body *")].map((e) => [
      e,
      getComputedStyle(e).fontSize,
      getComputedStyle(e).lineHeight,
    ]);
    for (const [e, size, line] of sizes) {
      e.style.fontSize = `${parseFloat(size) * 2}px`;
      if (line.endsWith("px")) e.style.lineHeight = `${parseFloat(line) * 2}px`;
    }
  });
}
try {
  await server.listen();
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  page.on("pageerror", (e) => errors.push(e.message));
  const item = {
    id: "fixture-carbon",
    title: "Carbon_Hunter.mp4",
    description: "Existing repository clip",
    mediaKind: "video",
    orientation: "landscape",
    collection: "Meet the line up",
    channelSection: "Meet the line up",
    localPreviewPath: null,
    cardArtworkPath: "/hardy/carbon-hunter-poster.jpg",
    artworkDisclosure: "Repository artwork",
    playbackStatus: "ready",
    playbackKind: "static_mp4",
    playbackEndpoint: null,
    previewPlaybackPath: "/hardy/carbon-hunter.mp4",
  };
  await page.route("**/api/v1/channels/hardy-rifles/official-media", (route) =>
    route.fulfill({
      json: {
        channel: { name: "Hardy Rifles", disclosure: "Fixture" },
        counts: { videos: 1, playableVideos: 1, pendingVideos: 0, images: 0 },
        items: [item],
      },
    }),
  );
  await page.route("**/api/v1/channels/hardy-rifles/contact-enquiries", (route) => {
    intercepted++;
    return route.fulfill(
      intercepted === 1
        ? { status: 503, json: { message: "Simulated service unavailable. Please retry." } }
        : { json: { reference: "ISOLATED-FIXTURE-RECEIPT" } },
    );
  });
  await page.route("**/*", (route) => {
    const request = route.request();
    if (new URL(request.url()).hostname !== "127.0.0.1") return route.abort();
    if (
      !["GET", "HEAD"].includes(request.method()) &&
      !request.url().endsWith("/contact-enquiries")
    ) {
      escapedMutations++;
      return route.abort();
    }
    return route.fallback();
  });
  await page.goto("http://127.0.0.1:5198");
  await page.getByRole("button", { name: "Play Carbon Hunter in the TNGO player" }).waitFor();
  await page.locator(".brandContactDetails summary").click();
  const checkbox = page.getByRole("checkbox");
  await checkbox.scrollIntoViewIfNeeded();
  await page.getByLabel("Your name", { exact: true }).focus();
  const unchecked = await checkbox.screenshot();
  await checkbox.focus();
  await page.keyboard.press("Space");
  await page.getByLabel("Your name", { exact: true }).focus();
  const checked = await checkbox.screenshot();
  await writeFile(output.replace(".json", "-consent-unchecked.png"), unchecked);
  await writeFile(output.replace(".json", "-consent-checked.png"), checked);
  add(
    "Keyboard consent toggles and has a visible checked state",
    (await checkbox.isChecked()) && !unchecked.equals(checked),
    { appearance: await checkbox.evaluate((e) => getComputedStyle(e).appearance) },
  );
  await page.getByLabel("Your name", { exact: true }).focus();
  const order = [];
  for (let i = 0; i < 7; i++) {
    await page.keyboard.press("Tab");
    order.push(
      await page.evaluate(
        () => document.activeElement?.getAttribute("name") || document.activeElement?.tagName,
      ),
    );
  }
  add(
    "Contact keyboard order skips honeypot and reaches submit",
    JSON.stringify(order) ===
      JSON.stringify([
        "replyEmail",
        "enquiryRoute",
        "country",
        "subject",
        "message",
        "consentConfirmed",
        "BUTTON",
      ]),
    { order },
  );
  await page.getByRole("button", { name: "Send enquiry" }).click();
  add(
    "Required-field validation prevents a request",
    intercepted === 0 &&
      (await page
        .getByLabel("Your name", { exact: true })
        .evaluate((e) => e === document.activeElement)),
  );
  await page.getByLabel("Your name", { exact: true }).fill("Isolated browser fixture");
  await page.getByLabel("Your email", { exact: true }).fill("fixture@example.invalid");
  await page.getByLabel("Subject", { exact: true }).fill("Isolated validation");
  await page
    .getByLabel("Message", { exact: true })
    .fill("Simulated enquiry; no server receives this message.");
  await checkbox.check();
  await page.getByRole("button", { name: "Send enquiry" }).click();
  await page.getByRole("alert").waitFor();
  add(
    "Simulated error preserves form and announces failure",
    (await page.getByLabel("Subject", { exact: true }).inputValue()) === "Isolated validation",
  );
  await page.getByRole("button", { name: "Send enquiry" }).click();
  await page.getByText("ISOLATED-FIXTURE-RECEIPT", { exact: false }).waitFor();
  add(
    "Simulated retry produces announced receipt and resets form",
    (await page.getByLabel("Your name", { exact: true }).inputValue()) === "" &&
      !(await checkbox.isChecked()),
  );
  for (const width of [360, 390])
    for (const scale of [1, 2]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("http://127.0.0.1:5198");
      await page.getByRole("button", { name: "Play Carbon Hunter in the TNGO player" }).waitFor();
      if (scale === 2) await doubleText(page);
      await page.locator(".brandContactDetails summary").click();
      const form = await geometry(page, ".brandContactForm");
      const doc = await page.evaluate(() => ({
        client: document.documentElement.clientWidth,
        scroll: document.documentElement.scrollWidth,
      }));
      add(
        `Contact at ${width}px / ${scale * 100}% text stays within width`,
        form.scroll <= form.client + 1 && doc.scroll <= doc.client + 1,
        { form, doc },
      );
      await page.getByRole("button", { name: "Play Carbon Hunter in the TNGO player" }).click();
      await page.getByRole("button", { name: "Pause film" }).waitFor();
      if (scale === 2)
        await page.getByRole("dialog").evaluate((e) => {
          const sizes = [e, ...e.querySelectorAll("*")].map((n) => [
            n,
            getComputedStyle(n).fontSize,
            getComputedStyle(n).lineHeight,
          ]);
          for (const [n, size, line] of sizes) {
            n.style.fontSize = `${parseFloat(size) * 2}px`;
            if (line.endsWith("px")) n.style.lineHeight = `${parseFloat(line) * 2}px`;
          }
        });
      const modal = await geometry(page, ".officialPlayer");
      add(
        `Player at ${width}px / ${scale * 100}% text stays within width`,
        modal.scroll <= modal.client + 1,
        { modal },
      );
      const close = page.getByRole("button", { name: "Close TNGO player" });
      await close.focus();
      await page.keyboard.press("Shift+Tab");
      add(
        `Player reverse Tab at ${width}px / ${scale * 100}% text remains visible`,
        await page.getByRole("button", { name: "Back to films" }).evaluate((e) => {
          const r = e.getBoundingClientRect();
          return (
            e === document.activeElement &&
            r.top >= 0 &&
            r.bottom <= innerHeight &&
            r.right <= innerWidth
          );
        }),
      );
      await page.locator("video").evaluate((v) => v.dispatchEvent(new Event("error")));
      await page.getByRole("button", { name: "Retry film" }).focus();
      const retry = await page.getByRole("button", { name: "Retry film" }).evaluate((e) => {
        const r = e.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return {
          reachable:
            r.top >= 0 &&
            r.bottom <= innerHeight &&
            r.right <= innerWidth &&
            (hit === e || e.contains(hit)),
          rect: { top: r.top, bottom: r.bottom, right: r.right },
        };
      });
      add(`Player retry at ${width}px / ${scale * 100}% text is reachable`, retry.reachable, retry);
      if (width === 360 && scale === 2)
        await page.screenshot({ path: output.replace(".json", "-player.png") });
      await page.keyboard.press("Escape");
      if (width === 360 && scale === 2) {
        await page
          .locator(".brandContactForm")
          .screenshot({ path: output.replace(".json", "-form.png") });
      }
    }
} catch (e) {
  add("Runner", false, { error: e.message });
} finally {
  await browser?.close();
  await server.close();
  const report = {
    observedAt: new Date().toISOString(),
    provenance:
      "Isolated Chromium real components/global and owned CSS; simulated 200% computed text/line sizes, not physical browser text settings; API requests intercepted, no enquiry sent",
    results,
    errors,
    interceptedEnquiries: intercepted,
    escapedMutations,
  };
  await writeFile(output, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
  if (results.some((r) => !r.passed) || errors.length || escapedMutations) process.exitCode = 1;
}
