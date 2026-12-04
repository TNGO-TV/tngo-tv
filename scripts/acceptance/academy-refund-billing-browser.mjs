import { fixtureLoggerPlugin } from "../../tests/support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { createNativeOrderFixture } from "../../tests/support/academy-order-fixture.mjs";
const root = process.cwd(),
  output = resolve(
    root,
    process.env.TNGO_EVIDENCE_DIR || ".sites-runtime/academy-refund-billing-browser",
  );
await mkdir(output, { recursive: true });
await build({
  entryPoints: ["app/account/billing/page.tsx"],
  bundle: true,
  platform: "node",
  format: "esm",
  jsx: "automatic",
  packages: "external",
  outfile: resolve(output, "billing-page.mjs"),
  loader: { ".css": "empty" },
  plugins: [
    fixtureLoggerPlugin,
    {
      name: "isolated-server-boundaries",
      setup(b) {
        b.onResolve({ filter: /(^|\/)db$/ }, () => ({ path: "db", namespace: "fixture" }));
        b.onResolve({ filter: /customer-auth$/ }, () => ({ path: "auth", namespace: "fixture" }));
        b.onResolve({ filter: /(site-header|subscription-panel)$/ }, (args) => ({
          path: args.path,
          namespace: "fixture",
        }));
        b.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({
          loader: "js",
          contents:
            args.path === "db"
              ? "export const getD1=()=>globalThis.__academyBilling.db;"
              : args.path === "auth"
                ? "export const requireCustomerUser=async()=>globalThis.__academyBilling.user;"
                : "export const SiteHeader=()=>null;export default ()=>null;",
        }));
      },
    },
  ],
});
const { default: BillingPage } = await import(pathToFileURL(resolve(output, "billing-page.mjs")));
const cleanups = [],
  f = await createNativeOrderFixture({ after: (fn) => cleanups.push(fn) });
const user = { accountUserId: "clerk:user_partialbrowser", email: "learner@fixture.test" };
globalThis.__academyBilling = { db: f.db, user };
const order = await f.createOrder({ accountUserId: user.accountUserId });
await f.pay(order.id);
await f.refund(order.id, 501, "re_browserPartial");
const partial = renderToStaticMarkup(await BillingPage());
await f.refund(order.id, 1999, "re_browserFull");
const full = renderToStaticMarkup(await BillingPage());
globalThis.__academyBilling.user = { accountUserId: "clerk:user_otherbrowser", email: user.email };
const other = renderToStaticMarkup(await BillingPage());
const css =
  (await readFile(resolve(root, "app/globals.css"), "utf8")) +
  "\n" +
  (await readFile(resolve(root, "app/account/billing/billing.css"), "utf8"));
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.TNGO_CHROMIUM_PATH || undefined,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  }),
  checks = [];
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 } }),
      page = await context.newPage();
    await context.route("**/*", (route) => route.abort());
    try {
      for (const [name, html] of [
        ["partial", partial],
        ["full", full],
        ["other-account", other],
      ]) {
        await page.setContent(
          '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' +
            css +
            "</style>" +
            html,
        );
        if (name === "partial") {
          await page.getByText("$5.01 refunded", { exact: true }).waitFor();
          await page.getByText("Payment confirmed", { exact: true }).waitFor();
          assert.equal(
            await page
              .getByRole("link", { name: "View order →", exact: true })
              .getAttribute("href"),
            "/academy/checkout/" + order.id,
          );
        } else if (name === "full") {
          await page.getByText("$25.00 refunded", { exact: true }).waitFor();
          await page.getByText("Refunded", { exact: true }).waitFor();
        } else {
          await page.getByText("You have no course orders yet.", { exact: true }).waitFor();
          assert.equal(await page.getByText("Stripe Paid Course", { exact: true }).count(), 0);
        }
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
        );
        await page.screenshot({
          path: resolve(output, name + "-" + width + ".png"),
          fullPage: true,
        });
        checks.push({ width, name, passed: true });
      }
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  for (const fn of cleanups.reverse()) await fn();
  delete globalThis.__academyBilling;
}
const result = {
  scope:
    "Actual billing server component, actual migrated database, actual Academy webhook/source/billing projection. Synthetic verified account and Stripe responses; unrelated header/subscription/invoice components omitted. External browser traffic blocked. No live writes.",
  checks,
};
await writeFile(resolve(output, "results.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result));
