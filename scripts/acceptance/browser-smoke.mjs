// Offline-only: the local Worker denies unconfigured providers. No live base URL option.
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { chromium, firefox, webkit } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { startCheckerWorker } from "../local-page-worker.mjs";
import { launchBrowser } from "../../tests/support/browser.mjs";
const engine = process.argv.find((a) => a.startsWith("--browser="))?.split("=")[1] ?? "chromium";
assert.ok(["chromium", "firefox", "webkit"].includes(engine));
const width = Number(process.argv.find((a) => a.startsWith("--width="))?.split("=")[1] ?? 1440);
assert.ok([390, 1440, 1920].includes(width));
const map = JSON.parse(await readFile("tests/fixtures/pages/routes.json", "utf8"));
const paths = ["/", "/watch", "/brands", "/academy", "/news", "/shop", "/enquire"];
const entries = Object.values(map.pages).filter((p) => paths.includes(p.route));
console.log("Starting local browser fixture", engine, width);
const worker = await startCheckerWorker(process.cwd(), entries);
let browser;
const receipt = [];
try {
  console.log("Local fixture ready");
  browser =
    engine === "chromium"
      ? await launchBrowser(chromium)
      : await { firefox, webkit }[engine].launch();
  for (const entry of entries) {
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
      reducedMotion: "reduce",
    });
    try {
      await context.addCookies([
        { name: "tngo_age", value: "1", url: worker.origin, sameSite: "Lax" },
      ]);
      const page = await context.newPage(),
        errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const response = await page.goto(worker.origin + (entry.checkPath ?? entry.route), {
        waitUntil: "networkidle",
      });
      assert.equal(response.status(), 200, entry.route);
      assert.deepEqual(errors, [], entry.route);
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        entry.route + " overflow",
      );
      await page.keyboard.press("Tab");
      assert.equal(await page.locator(":focus").textContent(), "Skip to main content");
      await page.keyboard.press("Enter");
      assert.equal(await page.evaluate(() => document.activeElement?.tagName), "MAIN");
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      receipt.push({
        route: entry.route,
        browser: engine,
        width,
        violations: results.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          targets: v.nodes.map((n) => n.target),
        })),
      });
      console.log(entry.route, results.violations.length + " accessibility violations");
    } finally {
      await context.close();
    }
  }
} finally {
  await browser?.close();
  await worker.close();
  await mkdir("artifacts/browser-smoke", { recursive: true });
  await writeFile(
    `artifacts/browser-smoke/${engine}-${width}.json`,
    JSON.stringify(receipt, null, 2),
  );
}
assert.ok(
  receipt.length === entries.length && receipt.every((r) => r.violations.length === 0),
  "WCAG 2.1 AA violations; see browser-smoke receipt",
);
