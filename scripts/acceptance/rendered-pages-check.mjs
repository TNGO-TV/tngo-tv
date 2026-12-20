// Opens every page in tests/fixtures/pages/routes.json in a real browser, against the built
// Worker and a disposable local D1, at phone (390) and desktop (1440) widths, and fails when a
// page is visibly broken. This is the check that would have stopped the Studio overview
// collapse (#370), /brands losing its stylesheets, extra headers, and "Label" placeholders.
//
//   npm run build && node scripts/acceptance/rendered-pages-check.mjs [--only=/studio,/brands] [--width=390]
//
// Screenshots and a JSON report go to artifacts/rendered-pages/ (CI uploads them).
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { startCheckerWorker } from "../../tests/helpers/trigger-page-worker.mjs";
import { launchBrowser } from "../../tests/support/browser.mjs";
import { AGE_COOKIE, inspectPage, problemsFor, WIDTHS } from "./rendered-pages-rules.mjs";

const root = process.cwd();
const out = path.join(root, "artifacts/rendered-pages");
const only = (process.argv.find((a) => a.startsWith("--only=")) ?? "")
  .slice("--only=".length)
  .split(",")
  .filter(Boolean);

const widthArg = process.argv.find((a) => a.startsWith("--width="));
const widths = widthArg ? [Number(widthArg.slice("--width=".length))] : WIDTHS;
const map = JSON.parse(await readFile(path.join(root, "tests/fixtures/pages/routes.json"), "utf8"));
// Public pages marked alsoSignedIn are opened a second time as a signed-in member: the
// header, account menu and member-only parts render differently (owner's homepage, 8 Dec).
const pages = Object.values(map.pages)
  .flatMap((page) =>
    page.alsoSignedIn
      ? [
          page,
          {
            ...page,
            identity: { id: "fixture_social", email: "social@tngo.test" },
            signedInPass: true,
          },
        ]
      : [page],
  )
  .filter((page) => !only.length || only.includes(page.route));
assert.ok(pages.length, "No pages to check");

await mkdir(out, { recursive: true });
const worker = await startCheckerWorker(root, pages);
const browser = await launchBrowser(chromium, worker.browserOptions);
const report = [];
let failed = 0;
try {
  for (const width of widths) {
    for (const entry of pages) {
      const target = entry.checkPath ?? entry.route;
      const result = {
        route: entry.route,
        path: target + (entry.signedInPass ? " (signed in)" : ""),
        width,
        problems: [],
      };
      report.push(result);
      if (target.includes("[")) {
        result.problems.push("dynamic route has no checkPath and fixture in routes.json");
        failed++;
        console.log("FAIL " + width + " " + target + "\n     - " + result.problems[0]);
        continue;
      }
      const context = await browser.newContext({
        ignoreHTTPSErrors: true,
        viewport: { width, height: 900 },
      });
      try {
        await context.addCookies([
          { name: AGE_COOKIE, value: "1", url: worker.origin, sameSite: "Lax" },
        ]);
        if (worker.hasIdentity(entry)) await worker.configure(context, entry);
        const page = await context.newPage();
        const consoleErrors = [];
        page.on("pageerror", (error) => consoleErrors.push("page error: " + error.message));
        page.on("console", (message) => {
          if (message.type() === "error") consoleErrors.push(message.text());
        });
        const failedRequests = [];
        page.on("response", (response) => {
          const url = new URL(response.url());
          if (
            url.origin === worker.origin &&
            url.pathname !== target &&
            // 4xx answers and 503 (a service such as Stripe or Mux has no key in this local run)
            // are expected; any other 5xx is a crash.
            ((response.status() >= 500 && response.status() !== 503) ||
              (response.status() === 404 && response.request().resourceType() !== "fetch"))
          )
            failedRequests.push(response.status() + " " + url.pathname);
        });
        const response = await page.goto(worker.origin + target, {
          waitUntil: "load",
          timeout: 60000,
        });
        await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
        const facts = await page.evaluate(inspectPage);
        result.status = response?.status() ?? 0;
        result.problems = problemsFor({
          route: entry.route,
          width,
          status: result.status,
          expectedStatus: entry.expectStatus ?? 200,
          bareResponse: entry.bareResponse === true,
          facts,
          consoleErrors,
          failedRequests,
        });
        // Client-side navigation from the header (how the owner hit the error on 8 Dec).
        if (entry.signedInPass && width >= 1024 && !result.problems.length) {
          await page.locator('header.tngoHeader a[href="/"]').first().click();
          await page.waitForURL(worker.origin + "/", { timeout: 15000 }).catch(() => {});
          await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
          if (await page.getByText(/This page could not load\./).count())
            result.problems.push("header Home link opens the error screen");
        }
        const file =
          (entry.route.replace(/[^\w]+/g, "_") || "home") +
          (entry.signedInPass ? "_signed-in" : "") +
          "_" +
          width +
          ".png";
        await page.screenshot({ path: path.join(out, file), fullPage: false });
        result.screenshot = file;
      } catch (error) {
        result.problems.push("could not open: " + String(error?.message ?? error).split("\n")[0]);
      } finally {
        await context.close();
      }
      if (result.problems.length) failed++;
      console.log(
        (result.problems.length ? "FAIL " : "ok   ") + width + " " + result.path,
        ...result.problems.map((p) => "\n     - " + p),
      );
    }
  }
} finally {
  await browser.close();
  await worker.close();
  await writeFile(
    path.join(out, `report-${widths.join("-")}.json`),
    JSON.stringify(report, null, 2),
  );
}
console.log(`RENDERED_PAGES ${JSON.stringify({ checked: report.length, failed, widths })}`);
process.exit(failed ? 1 : 0);
