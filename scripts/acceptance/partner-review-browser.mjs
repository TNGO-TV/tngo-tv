import { fixtureLoggerPlugin } from "../../tests/support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { studiosFixture } from "../../tests/helpers/studios-fixture.mjs";
const root = process.cwd(),
  scratch = resolve(root, ".sites-runtime/partner-review-browser"),
  evidence = resolve(
    root,
    process.env.TNGO_EVIDENCE_DIR || ".sites-runtime/evidence/partner-review-browser",
  );
await mkdir(scratch, { recursive: true });
await mkdir(evidence, { recursive: true });
await build({
  stdin: {
    contents:
      'import React from"react";import{createRoot}from"react-dom/client";import Page from"./app/studio/partners/page";import"./app/globals.css";import"./app/v11.css";createRoot(document.getElementById("root")).render(<Page/>);',
    resolveDir: root,
    loader: "tsx",
  },
  bundle: true,
  conditions: ["style"],
  format: "esm",
  jsx: "automatic",
  external: ["/studio/portal/*"],
  outfile: resolve(scratch, "fixture.js"),
  plugins: [
    fixtureLoggerPlugin,
    {
      name: "next-link-boundary",
      setup(b) {
        b.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "fixture" }));
        b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          loader: "tsx",
          resolveDir: root,
          contents:
            'import React from"react";export default function Link({children,...props}){return <a {...props}>{children}</a>}',
        }));
      },
    },
  ],
});
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.TNGO_CHROMIUM_PATH || undefined,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const checks = [];
try {
  for (const width of [390, 1440]) {
    const f = await studiosFixture(),
      context = await browser.newContext({ viewport: { width, height: 900 } }),
      page = await context.newPage(),
      errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    let failSave = false,
      holdSave = false,
      releasePending;
    await context.route("**/*", async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.origin !== "http://127.0.0.1:5198") return route.abort();
      if (url.pathname.startsWith("/api/studio/partner-messages")) {
        if (failSave && req.method() === "PATCH") {
          failSave = false;
          return route.fulfill({
            status: 503,
            contentType: "application/json",
            body: '{"message":"Temporary fixture failure."}',
          });
        }
        if (holdSave && req.method() === "PATCH") {
          holdSave = false;
          await new Promise((resolve) => {
            releasePending = resolve;
          });
        }
        const body = req.postData(),
          request = new Request(req.url(), {
            method: req.method(),
            headers: req.headers(),
            ...(body ? { body } : {}),
          });
        const id = url.pathname.split("/")[4],
          handler = id ? f.routes.partner : f.routes.partners;
        const response = await handler[req.method()](request, {
          params: Promise.resolve({ messageId: id }),
        });
        return route.fulfill({
          status: response.status,
          headers: Object.fromEntries(response.headers),
          body: await response.text(),
        });
      }
      if (["/fixture.js", "/fixture.css"].includes(url.pathname))
        return route.fulfill({
          contentType: url.pathname.endsWith(".js") ? "text/javascript" : "text/css",
          body: await readFile(resolve(scratch, url.pathname.slice(1))),
        });
      if (/^\/(?:studio\/portal|branding)\/[a-zA-Z0-9_.-]+$/.test(url.pathname))
        return route.fulfill({ body: await readFile(resolve(root, "public" + url.pathname)) });
      if (url.pathname === "/studio/partners")
        return route.fulfill({
          contentType: "text/html",
          body: '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script type="module" src="/fixture.js"></script>',
        });
      return route.abort();
    });
    try {
      await page.goto("http://127.0.0.1:5198/studio/partners");
      const card = page
        .locator(".partnerRegistryGrid article")
        .filter({
          has: page.getByRole("heading", { name: "TNGO Origin launch signal", exact: true }),
        });
      await card.getByRole("button", { name: "Edit", exact: true }).click();
      const save = page.getByRole("button", { name: "Save audited change", exact: true }),
        consent = page.getByRole("checkbox");
      assert.equal(await save.isDisabled(), true);
      await consent.check();
      assert.equal(await save.isEnabled(), true);
      await page
        .getByLabel("Headline", { exact: true })
        .fill("Reviewed fixture placement " + width);
      assert.equal(await consent.isChecked(), false);
      assert.equal(await save.isDisabled(), true);
      await consent.check();
      await save.click();
      await page.getByRole("status").waitFor();
      assert.equal(
        f.raw
          .prepare("SELECT headline FROM partner_messages WHERE id='partner_house_origin_v11'")
          .get().headline,
        "Reviewed fixture placement " + width,
      );
      const audit = JSON.parse(
        f.raw
          .prepare(
            "SELECT payload_json FROM audit_events WHERE entity_id='partner_house_origin_v11'",
          )
          .get().payload_json,
      );
      assert.equal(audit.publicationReview.version, 2);
      assert.equal(audit.publicationReview.rightsConfirmed, true);
      checks.push({
        width,
        name: "Actual owner form requires exact review, resets on edits, and writes versioned publication evidence",
        passed: true,
      });
      await card.getByRole("button", { name: "Pause", exact: true }).click();
      await page.getByRole("status").filter({ hasText: "now paused" }).waitFor();
      assert.equal(
        f.raw
          .prepare("SELECT status FROM partner_messages WHERE id='partner_house_origin_v11'")
          .get().status,
        "paused",
      );
      await card.getByRole("button", { name: "Review & activate", exact: true }).click();
      assert.equal(await consent.isChecked(), false);
      await consent.check();
      await save.click();
      await page.getByRole("status").filter({ hasText: "Partner message saved" }).waitFor();
      checks.push({
        width,
        name: "Pause remains immediate; reactivation opens the actual review without releasing on click",
        passed: true,
      });
      await page.getByLabel("Headline", { exact: true }).fill("Retry reviewed fixture " + width);
      await consent.check();
      failSave = true;
      await save.click();
      await page.getByRole("alert").filter({ hasText: "Temporary fixture failure" }).waitFor();
      assert.equal(
        await page.getByLabel("Headline", { exact: true }).inputValue(),
        "Retry reviewed fixture " + width,
      );
      assert.equal(await consent.isChecked(), true);
      await save.click();
      await page.getByRole("status").waitFor();
      await consent.focus();
      assert.equal(await consent.evaluate((el) => el === document.activeElement), true);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      await page.screenshot({
        path: resolve(evidence, "review-" + width + ".png"),
        fullPage: true,
      });
      checks.push({
        width,
        name: "Transient save failure keeps exact reviewed draft and retries; keyboard/mobile layout remains usable",
        passed: true,
      });
      await page.getByLabel("Headline", { exact: true }).fill("Pending reviewed save " + width);
      await consent.check();
      holdSave = true;
      await save.click();
      await page.waitForFunction(() =>
        document.querySelector('input[type="file"]').matches(":disabled"),
      );
      assert.equal(await page.locator('input[type="file"]').isDisabled(), true);
      assert.equal(await page.getByLabel("Headline", { exact: true }).isDisabled(), true);
      releasePending();
      await page.getByRole("status").waitFor();
      assert.equal(await page.locator('input[type="file"]').isEnabled(), true);
      checks.push({
        width,
        name: "All draft controls are disabled during a pending save so a late reply cannot erase a newer artwork selection",
        passed: true,
      });
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
      f.close();
    }
  }
} finally {
  await browser.close();
}
const result = {
  scope:
    "Actual owner React form, routes, validation, audit/outbox and migrated SQLite. Synthetic owner identity ingress; no live advertising, media upload or external requests.",
  checks,
};
await writeFile(resolve(evidence, "results.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result));
