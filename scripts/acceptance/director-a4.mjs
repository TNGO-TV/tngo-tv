/** Real built TNGO routes + disposable migrated D1/local identity; render worker/media remain synthetic. */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { AGE_COOKIE } from "./rendered-pages-rules.mjs";
import { startCheckerWorker } from "../local-page-worker.mjs";
import { launchBrowser } from "../../tests/support/browser.mjs";
import { loadDirector } from "../../tests/helpers/director-loader.mjs";
const { createDirectorFixture } = await loadDirector("tests/fixtures/director-worker.ts");
const output = resolve(process.argv[2] ?? "docs/evidence/director-a4");
const media = resolve(".sites-runtime/director-a4");
await mkdir(output, { recursive: true });
await mkdir(media, { recursive: true });
execFileSync(
  "ffmpeg",
  [
    "-y",
    "-f",
    "lavfi",
    "-i",
    "color=c=0x315d61:s=640x360:d=2",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=220:duration=2",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-movflags",
    "+faststart",
    `${media}/synthetic.mp4`,
  ],
  { stdio: "ignore" },
);
execFileSync(
  "ffmpeg",
  [
    "-y",
    "-f",
    "lavfi",
    "-i",
    "color=c=0x315d61:s=640x360:d=1",
    "-frames:v",
    "1",
    `${media}/synthetic.png`,
  ],
  { stdio: "ignore" },
);
const owner = { route: "/studio", identity: { id: "fixture_owner", email: "owner@tngo.test" } };
const viewer = { route: "/studio", identity: { id: "fixture_social", email: "social@tngo.test" } };
const browser = await launchBrowser(chromium, { headless: true, args: ["--no-sandbox"] });
const receipts = [];
const requests = [];
let worker;
async function contextFor(entry, width = 1440) {
  const context = await browser.newContext({ viewport: { width, height: 1000 } });
  context.setDefaultTimeout(20000);
  await context.addCookies([{ name: AGE_COOKIE, value: "1", url: worker.origin }]);
  if (entry) await worker.configure(context, entry);
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === worker.origin ? route.continue() : route.abort(),
  );
  return context;
}
try {
  console.log("A4: start local off-gate worker");
  worker = await startCheckerWorker(process.cwd(), [owner, viewer]);
  console.log("A4: off-gate worker ready");
  const off = await contextFor(owner);
  const offPage = await off.newPage();
  const offResponse = await offPage.goto(worker.origin + "/studio", {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  console.log("A4: off page loaded");
  assert.equal(offResponse.status(), 200);
  const gate = await off.request.get(worker.origin + "/api/studio/director/access", {
    timeout: 20000,
  });
  console.log("A4: off access responded " + gate.status());
  assert.deepEqual(await gate.json(), {
    enabled: false,
    fixtureControls: false,
    offlineReview: false,
  });
  assert.equal(await offPage.locator(".director").count(), 0);
  receipts.push({ gate: "off", route: "/studio", status: 200, directorVisible: false });
  console.log("A4: off gate passed");
  await off.close();
  await worker.close();
  worker = await startCheckerWorker(process.cwd(), [owner, viewer], {}, { directorEnabled: true });
  console.log("A4: enabled worker ready");
  for (const entry of [null, viewer]) {
    const context = await contextFor(entry);
    const access = await context.request.get(worker.origin + "/api/studio/director/access");
    assert.ok([401, 403].includes(access.status()));
    const snapshot = await context.request.get(worker.origin + "/api/studio/director");
    assert.ok([401, 403].includes(snapshot.status()));
    const mutation = await context.request.post(
      worker.origin + "/api/studio/director/opli/projects/fixture_project/approve",
      { headers: { origin: worker.origin }, data: { version: "render_bundle_2" } },
    );
    assert.ok([401, 403].includes(mutation.status()));
    const news = await context.request.post(worker.origin + "/api/studio/news", {
      headers: { origin: worker.origin },
      multipart: { article: JSON.stringify({ slug: "denied-fixture" }) },
    });
    assert.equal(news.status(), 403);
    const page = await context.newPage();
    const deniedPage = await page.goto(worker.origin + "/studio");
    assert.equal(await page.locator(".director").count(), 0);
    receipts.push({
      role: entry ? "signed-in member" : "anonymous",
      accessStatus: access.status(),
      newsroomStatus: news.status(),
      documentStatus: deniedPage.status(),
      denied: true,
    });
    await context.close();
  }
  console.log("A4: denied roles passed");
  const live = await contextFor(owner);
  const livePage = await live.newPage();
  await livePage.goto(worker.origin + "/studio");
  await livePage.getByText(/Worker connection not configured/).waitFor();
  if ((await livePage.locator(".director-intake").getAttribute("open")) === null)
    await livePage.locator(".director-intake summary").click();
  assert.equal(
    await livePage.getByRole("button", { name: "Save brief & upload privately" }).isDisabled(),
    true,
  );
  assert.equal(
    (
      await live.request.get(worker.origin + "/api/studio/director/opli/projects/fixture_project")
    ).status(),
    503,
  );
  assert.equal(
    (
      await live.request.post(
        worker.origin + "/api/studio/director/opli/projects/fixture_project/approve",
        { headers: { origin: "https://external.invalid" }, data: { version: "render_bundle_2" } },
      )
    ).status(),
    403,
  );
  receipts.push({ unsupportedCapabilities: "disabled", unconfiguredServerBoundary: 503 });
  await live.close();
  console.log("A4: unsupported capabilities disabled");
  for (const width of [1440, 390]) {
    console.log("A4: native route journey at " + width);
    const fixture = createDirectorFixture();
    const context = await contextFor(owner, width);
    await context.route("**/api/studio/director/access", async (route) => {
      const response = await route.fetch();
      assert.equal(response.status(), 200);
      const access = await response.json();
      assert.equal(access.enabled, true);
      assert.equal(access.fixtureControls, false);
      assert.equal(access.offlineReview, false);
      // Only this test interceptor enables hypothetical capabilities after the REAL server owner check.
      await route.fulfill({ response, json: { ...access, fixtureControls: true } });
    });
    await context.route("**/api/studio/director{,/**}", async (route) => {
      const incoming = route.request();
      const url = new URL(incoming.url());
      if (url.pathname.endsWith("/access")) return route.fallback();
      const response = await fixture.fetch(
        new Request(url, {
          method: incoming.method(),
          headers: { ...incoming.headers(), "x-fixture-role": "director" },
          ...(incoming.postDataBuffer() ? { body: incoming.postDataBuffer() } : {}),
        }),
      );
      requests.push({ path: url.pathname, method: incoming.method(), status: response.status });
      if (url.pathname.includes("/media/") && response.ok) {
        const { fixtureMedia } = await response.json();
        return route.fulfill({
          status: 200,
          contentType:
            fixtureMedia === "vtt"
              ? "text/vtt"
              : fixtureMedia === "thumbnail"
                ? "image/png"
                : "video/mp4",
          body:
            fixtureMedia === "vtt"
              ? "WEBVTT\n\n00:00.000 --> 00:02.000\nSynthetic volunteer interview.\n"
              : await readFile(
                  `${media}/synthetic.${fixtureMedia === "thumbnail" ? "png" : "mp4"}`,
                ),
        });
      }
      await route.fulfill({
        status: response.status,
        contentType: "application/json",
        body: await response.text(),
      });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/studio/news" && request.method() === "POST")
        requests.push({
          path: "/api/studio/news",
          method: "POST",
          contentType: request.headers()["content-type"],
        });
    });
    assert.equal((await page.goto(worker.origin + "/studio")).status(), 200);
    const director = page.locator(".director");
    await director.getByRole("heading", { name: "Director view", exact: true }).waitFor();
    const nav = await page
      .locator(".operationsStudio nav a")
      .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    assert.ok(nav.includes("/studio/news"));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await director.getByRole("button", { name: "Open signed preview" }).click();
    await page.waitForFunction(() => document.querySelector(".director video")?.readyState >= 2);
    await director.getByRole("button", { name: "Start timer" }).click();
    await page.waitForFunction(
      () => Number(document.querySelector(".director output").textContent.replace("s", "")) >= 1,
    );
    await director.getByRole("button", { name: "Stop & save time" }).click();
    await page.waitForFunction(() =>
      document.querySelector(".director-timer small")?.textContent.includes("review 1s"),
    );
    for (const kind of ["Episode", "Teaser", "Vertical highlight", "Thumbnail", "VTT captions"]) {
      await director
        .locator(".director-artifacts")
        .getByRole("button", { name: new RegExp(`^${kind}`) })
        .click();
      await director.getByRole("button", { name: "Open signed preview" }).click();
      await director.getByRole("button", { name: "Approve this artifact" }).click();
      await page.waitForFunction(() => !document.querySelector(".director-head button").disabled);
    }
    await director.getByRole("button", { name: "Create newsroom draft" }).click();
    const draftLink = director.getByRole("link", { name: "Open newsroom draft" });
    await draftLink.waitFor();
    const href = await draftLink.getAttribute("href");
    const slug = new URL(href, worker.origin).searchParams.get("draft");
    const saved = await (
      await context.request.get(worker.origin + "/api/studio/news?slug=" + slug)
    ).json();
    assert.equal(saved.state, "Draft");
    assert.equal(saved.source, "studio");
    assert.ok(saved.bodyJson.includes("https://tngo.tv/studio?director=harbor&source=source_1"));
    await director.getByRole("button", { name: "Open signed preview" }).click();
    await director.locator("pre").filter({ hasText: "WEBVTT" }).waitFor();
    await director.screenshot({ path: `${output}/director-${width}.png` });
    await draftLink.click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    assert.equal(await dialog.getByRole("link", { name: "Open private source" }).count(), 1);
    assert.equal(await dialog.getByRole("button", { name: /publish/i }).count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await dialog.getByRole("button", { name: "Save draft", exact: true }).click();
    await page.getByText("Draft saved.", { exact: true }).waitFor();
    const edited = await (
      await context.request.get(worker.origin + "/api/studio/news?slug=" + slug)
    ).json();
    assert.equal(edited.state, "Draft");
    assert.ok(edited.bodyJson.includes("https://tngo.tv/studio?director=harbor&source=source_1"));
    await page.screenshot({ path: `${output}/newsroom-draft-${width}.png` });
    await page.goto(worker.origin + "/studio?director=harbor&source=source_1");
    await director.getByText("synthetic-harbor.mp4 · 100% · saved privately").waitFor();
    await director.getByLabel("Direction for this render").fill("Open on the volunteer interview.");
    await director.getByRole("button", { name: "Request revised render" }).click();
    await page.waitForFunction(() =>
      document.querySelector(".director-version")?.textContent.includes("render_2"),
    );
    assert.equal(
      await director.getByRole("button", { name: "Approve this artifact" }).isDisabled(),
      true,
    );
    assert.equal(
      (await (await context.request.get(worker.origin + "/api/studio/news?slug=" + slug)).json())
        .state,
      "Draft",
    );
    assert.deepEqual(errors, []);
    receipts.push({
      width,
      route: "/studio",
      realBuiltRoutes: true,
      localIdentity: true,
      syntheticRenderWorker: true,
      navigationLinks: nav,
      overflow: false,
      artifacts: 5,
      nativeDraft: slug,
      draftState: "Draft",
      newsroomDeepLinkOpened: true,
      sourceLink: true,
      noPublish: true,
    });
    await context.close();
  }
  assert.ok(
    requests
      .filter((item) => item.path === "/api/studio/news")
      .every((item) => item.contentType.startsWith("multipart/form-data")),
  );
  await writeFile(
    `${output}/browser-receipt.json`,
    JSON.stringify(
      {
        kind: "built TNGO routes and native newsroom on disposable D1; synthetic worker only; not joined proof",
        receipts,
        requests,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(JSON.stringify(receipts, null, 2));
} catch (error) {
  console.error(error);
  throw error;
} finally {
  await browser.close();
  await worker?.close();
}
