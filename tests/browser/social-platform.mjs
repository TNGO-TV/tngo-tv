// Browser acceptance against the built Worker, actual routes and disposable D1/R2 only.
// Run after build: node tests/browser/social-platform.mjs
// No route interception, replacement browser, production writes or fabricated app feed.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, firefox, webkit } from "playwright";
import { pathToFileURL } from "node:url";
import { AGE_COOKIE } from "../../scripts/acceptance/rendered-pages-rules.mjs";

const root = process.cwd();
const output = path.join(root, "artifacts/social-platform");
await mkdir(output, { recursive: true });
const member = {
  route: "/social",
  fixture: "tests/fixtures/pages/social.sql",
  identity: { id: "fixture_social", email: "social@tngo.test" },
};
// The common checker exposes D1/R2 only in its mail/TLS mode. Expose the same handles
// on its HTTP local-origin mode without changing any application handler or authorization.
const helperPath = path.join(root, ".sites-runtime/social-local-worker.mjs");
await mkdir(path.dirname(helperPath), { recursive: true });
const helper = (await readFile(path.join(root, "scripts/local-page-worker.mjs"), "utf8"))
  .replace(
    '"../tests/support/miniflare.mjs"',
    JSON.stringify(pathToFileURL(path.join(root, "tests/support/miniflare.mjs")).href),
  )
  .replace(
    '"./local-sessions.mjs"',
    JSON.stringify(pathToFileURL(path.join(root, "scripts/local-sessions.mjs")).href),
  )
  .replace(
    "...(mailDirectory\n        ? {\n            localDatabase:",
    "...(true\n        ? {\n            localDatabase:",
  );
await writeFile(helperPath, helper);
const { startCheckerWorker } = await import(pathToFileURL(helperPath).href);
const worker = await startCheckerWorker(root, [
  member,
  { route: "/watch", fixture: "tests/fixtures/pages/zinzan-film.sql" },
]);
const report = [];
try {
  // Exercise publication filtering through the real server in disposable storage. The image
  // is an existing packaged channel asset; these labelled fixture records never leave this DB.
  const db = worker.localDatabase;
  const image = await readFile(
    path.join(root, "public/branding/channels/berger-bullets/flare-1.webp"),
  );
  await worker.localMedia.put("social-browser/flare.webp", image, {
    httpMetadata: { contentType: "image/webp" },
  });
  await db
    .prepare(
      `INSERT INTO brand_flares (id, channel_id, body, image_key, image_width, image_height, image_alt, rights_confirmed, created_by, created_at)
    SELECT 'flare_0123456789abcdef0123456789abcdef', id, 'Browser acceptance fixture: published channel Flare.', 'social-browser/flare.webp', 1080, 1350, 'Existing Berger channel photograph', 1, 'browser@tngo.test', ? FROM channels WHERE slug='berger-bullets'`,
    )
    .bind(new Date().toISOString())
    .run();
  await db
    .prepare(
      `INSERT INTO brand_flares (id, channel_id, body, image_key, image_width, image_height, image_alt, rights_confirmed, created_by, created_at)
    SELECT 'flare_1123456789abcdef0123456789abcdef', channel_id, 'Browser acceptance fixture: second published channel Flare.', image_key, image_width, image_height, image_alt, rights_confirmed, created_by, created_at FROM brand_flares WHERE id='flare_0123456789abcdef0123456789abcdef'`,
    )
    .run();
  for (const [engine, type] of Object.entries({ chromium, firefox, webkit })) {
    let browser;
    try {
      browser = await type.launch({ headless: true, timeout: 20000 });
    } catch (error) {
      report.push({ engine, status: "launch-blocked", error: error.message });
      continue;
    }
    try {
      for (const viewport of [
        { width: 1440, height: 900 },
        { width: 390, height: 844 },
      ]) {
        const row = {
          engine,
          version: browser.version(),
          viewport,
          checks: [],
          errors: [],
          network: [],
        };
        report.push(row);
        for (const signedIn of [false, true]) {
          const context = await browser.newContext({ viewport, ignoreHTTPSErrors: true });
          try {
            if (signedIn) await worker.configure(context, member);
            await context.addCookies([{ name: AGE_COOKIE, value: "1", url: worker.origin }]);
            const page = await context.newPage();
            const errors = [];
            page.on("pageerror", (error) => errors.push(error.message));
            page.on("console", (message) => {
              if (message.type() === "error") errors.push(message.text());
            });
            page.on("response", (response) => {
              if (response.status() >= 400 && new URL(response.url()).origin === worker.origin)
                row.network.push({
                  signedIn,
                  status: response.status(),
                  path: new URL(response.url()).pathname,
                });
            });
            page.on("requestfailed", (request) => {
              if (!/abort|cancel|NS_BINDING_ABORTED/i.test(request.failure()?.errorText ?? ""))
                row.network.push({
                  signedIn,
                  path: new URL(request.url()).pathname,
                  failure: request.failure()?.errorText,
                });
            });
            const response = await page.goto(worker.origin + "/social", {
              waitUntil: "networkidle",
              timeout: 60000,
            });
            const state = signedIn ? "signed-in" : "signed-out";
            await page.screenshot({
              path: path.join(output, `${engine}-${viewport.width}-${state}.png`),
              fullPage: false,
            });
            assert.equal(response.status(), 200);
            if (new URL(page.url()).pathname !== "/social") {
              row.checks.push({
                state,
                status: "blocked",
                actualPath: new URL(page.url()).pathname,
                reason: "Shared access map redirects before Social renders",
              });
              continue;
            }
            await page.locator(".sx-feed article").first().waitFor();
            const geometry = await page.evaluate(() => {
              const shell = document.querySelector(".socialShell");
              return {
                overflow: document.documentElement.scrollWidth > innerWidth,
                canvas: getComputedStyle(shell).backgroundColor,
                navWidth: document.querySelector(".sc-sidebar").getBoundingClientRect().width,
                railWidth: document.querySelector(".sx-rail").getBoundingClientRect().width,
                streamWidth: document.querySelector(".sx-column").getBoundingClientRect().width,
                smallText: [...shell.querySelectorAll("button,a,p,small,span")]
                  .filter(
                    (el) =>
                      el.getClientRects().length &&
                      el.textContent.trim() &&
                      parseFloat(getComputedStyle(el).fontSize) < 12,
                  )
                  .map((el) => el.className),
                distortedIcons: [...shell.querySelectorAll("svg.sc-icon")]
                  .filter((el) => {
                    const r = el.getBoundingClientRect();
                    return r.width && Math.abs(r.width - r.height) > 1;
                  })
                  .map((el) => el.parentElement.className),
              };
            });
            if (viewport.width < 1080) {
              geometry.smallTapTargets = await page
                .locator(".sx-promptActions a, .sc-mobileHead a, .sc-tabbar a")
                .evaluateAll((elements) =>
                  elements
                    .filter(
                      (el) =>
                        el.getClientRects().length &&
                        (el.getBoundingClientRect().height < 44 ||
                          el.getBoundingClientRect().width < 44),
                    )
                    .map((el) => el.textContent.trim()),
                );
              assert.deepEqual(geometry.smallTapTargets, [], "Mobile tap targets below 44px");
            }
            row.checks.push({ state, status: "rendered", geometry });
            assert.equal(geometry.overflow, false, "Horizontal overflow");
            assert.deepEqual(geometry.smallText, [], "UI text below 12px");
            assert.deepEqual(geometry.distortedIcons, [], "Distorted SVG icons");
            if (viewport.width >= 1080) {
              assert.equal(geometry.navWidth, 248);
              assert.equal(geometry.railWidth, 320);
              assert.ok(geometry.streamWidth >= 500 && geometry.streamWidth <= 640);
            }
            if (signedIn) {
              row.stage = "feed tabs";
              await page.getByRole("button", { name: "Brand Channels", exact: true }).click();
              await page.locator(".sx-brandFlare").first().waitFor();
              assert.equal(await page.locator(".sx-flare:not(.sx-brandFlare)").count(), 0);
              await page.getByRole("button", { name: "For you", exact: true }).click();
              if (viewport.width >= 1080) {
                row.stage = "search and follow";
                const search = page.getByRole("searchbox", { name: "Search Social", exact: true });
                await search.fill("No matching channel 123");
                await page.getByText("No channels match your search.", { exact: true }).waitFor();
                await search.fill("");
                const follow = page.locator(".sp-channel > button").first();
                const [response] = await Promise.all([
                  page.waitForResponse(
                    (r) =>
                      r.url().includes("/api/account/brands/") && r.request().method() === "PUT",
                  ),
                  follow.click(),
                ]);
                assert.equal(response.status(), 200);
                await page.waitForFunction(
                  () =>
                    document.querySelector(".sp-channel > button")?.getAttribute("aria-pressed") ===
                    "true",
                );
              }
              row.stage = "member reactions";
              const card = page.locator(".sx-flare").filter({ hasText: "First group at 300 m" });
              const hit = card.getByRole("button", { name: "Hit", exact: true });
              const wasHit = await hit.getAttribute("aria-pressed");
              await hit.click();
              await page.waitForFunction(
                () =>
                  !document.querySelector('.sx-flare:not(.sx-brandFlare) button[aria-label="Hit"]')
                    ?.disabled,
              );
              assert.notEqual(await hit.getAttribute("aria-pressed"), wasHit);
              await card.getByRole("button", { name: "Flip", exact: true }).click();
              const flip = page
                .getByRole("dialog")
                .getByRole("button", { name: /Flip to my followers|Remove Flip/ });
              await flip.click();
              await page.getByRole("dialog").waitFor({ state: "hidden" });
              await card.getByRole("button", { name: /Save.*Bunker/ }).click();
              row.stage = "open viewer";
              await page.locator(".sx-brandFlareTrigger").first().click();
              const viewer = page.getByRole("dialog", { name: /flare/ });
              await viewer.waitFor();
              await page.screenshot({
                path: path.join(output, `${engine}-${viewport.width}-viewer.png`),
              });
              await viewer.getByRole("button", { name: "Pause", exact: true }).click();
              const before = await viewer.locator("progress").first().getAttribute("value");
              await page.waitForTimeout(300);
              assert.equal(await viewer.locator("progress").first().getAttribute("value"), before);
              await viewer.getByRole("button", { name: "Resume", exact: true }).click();
              row.stage = "hold and swipe";
              const media = viewer.locator(".sp-viewerMedia");
              const box = await media.boundingBox();
              await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.5);
              await page.mouse.down();
              const held = await viewer.locator("progress").first().getAttribute("value");
              await page.waitForTimeout(350);
              assert.equal(await viewer.locator("progress").first().getAttribute("value"), held);
              await page.mouse.up();
              // The viewer shares pointer gesture handling across mouse, pen and touch.
              await page.mouse.move(box.x + box.width * 0.8, box.y + 100);
              await page.mouse.down();
              await page.mouse.move(box.x + box.width * 0.2, box.y + 100, { steps: 5 });
              await page.mouse.up();
              await page.waitForFunction(
                () => document.querySelector(".sp-viewerNav span")?.textContent === "2 / 2",
              );
              await viewer.getByRole("button", { name: "Previous post", exact: true }).click();
              await page.waitForFunction(
                () => document.querySelector(".sp-viewerNav span")?.textContent === "1 / 2",
              );
              row.stage = "tap navigation";
              await page.mouse.click(box.x + box.width * 0.8, box.y + 100);
              await page.waitForFunction(
                () => document.querySelector(".sp-viewerNav span")?.textContent === "2 / 2",
              );
              await page.mouse.click(box.x + box.width * 0.2, box.y + 100);
              await page.waitForFunction(
                () => document.querySelector(".sp-viewerNav span")?.textContent === "1 / 2",
              );
              if (engine === "chromium" && viewport.width === 390) {
                row.stage = "touch swipe";
                const touch = await context.newCDPSession(page);
                await touch.send("Emulation.setTouchEmulationEnabled", {
                  enabled: true,
                  maxTouchPoints: 1,
                });
                await touch.send("Input.dispatchTouchEvent", {
                  type: "touchStart",
                  touchPoints: [{ x: box.x + box.width * 0.8, y: box.y + 100 }],
                });
                await touch.send("Input.dispatchTouchEvent", {
                  type: "touchMove",
                  touchPoints: [{ x: box.x + box.width * 0.2, y: box.y + 100 }],
                });
                await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
                await page.waitForFunction(
                  () => document.querySelector(".sp-viewerNav span")?.textContent === "2 / 2",
                );
                await touch.send("Emulation.setTouchEmulationEnabled", { enabled: false });
                await touch.detach();
              }
              await viewer.getByRole("button", { name: "Close viewer", exact: true }).click();
              await viewer.waitFor({ state: "hidden" });
              row.stage = "comment";
              await card.getByRole("link", { name: "Reply", exact: true }).click();
              await page.getByPlaceholder("Add a comment").fill("Browser acceptance reply.");
              await page.getByRole("button", { name: "Comment", exact: true }).click();
              await page
                .locator(".sx-comment")
                .getByText("Browser acceptance reply.", { exact: true })
                .first()
                .waitFor();
              row.stage = "complete";
              row.checks.push({
                state,
                status: "interactions-passed",
                actions: [
                  "Hit",
                  "Flip",
                  "Bunker",
                  "viewer",
                  "pause",
                  "hold",
                  "swipe",
                  "left/right tap",
                  ...(engine === "chromium" && viewport.width === 390 ? ["touch swipe"] : []),
                  "previous",
                  "close",
                  "Comment",
                  "feed tabs",
                  ...(viewport.width >= 1080 ? ["search", "Follow"] : []),
                ],
              });
            }
            row.errors.push(...errors);
          } catch (error) {
            row.errors.push(`${signedIn ? "member" : "visitor"}: ${error.message}`);
          } finally {
            await context.close();
          }
        }
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  await worker.close();
}
await writeFile(path.join(output, "report.json"), JSON.stringify(report, null, 2));
for (const row of report) console.log(JSON.stringify(row));
if (
  report.some(
    (row) =>
      row.status === "launch-blocked" ||
      row.errors?.length ||
      row.network?.length ||
      row.checks?.some((check) => check.status === "blocked"),
  )
)
  process.exitCode = 1;
