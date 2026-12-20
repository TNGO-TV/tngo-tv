import assert from "node:assert/strict";
import test from "node:test";
import { chromium, expect } from "playwright/test";
import { startCheckerWorker } from "./helpers/trigger-page-worker.mjs";
import { launchBrowser } from "./support/browser.mjs";

test("late profile save responses preserve newer edits", async (t) => {
  const owner = { route: "/studio" };
  const worker = await startCheckerWorker(process.cwd(), [owner]);
  t.after(() => worker.close());
  const browser = await launchBrowser(chromium, worker.browserOptions);
  t.after(() => browser.close());
  await t.test("a newer edit on the same channel saves at the advanced version", async (t) => {
    const context = await browser.newContext();
    t.after(() => context.close());
    await worker.configure(context, owner);
    const page = await context.newPage();
    const started = Promise.withResolvers(),
      release = Promise.withResolvers();
    t.after(() => release.resolve());
    let profile = { version: 1, draft: { description: "Original" } };
    const versions = [];
    await page.route("**/channels/pof-usa/public-profile", async (route) => {
      if (route.request().method() === "POST") {
        const { expectedVersion, description } = route.request().postDataJSON();
        versions.push(expectedVersion);
        if (expectedVersion !== profile.version) return route.fulfill({ status: 409, json: {} });
        profile = { version: expectedVersion + 1, draft: { description } };
        if (versions.length === 1) {
          started.resolve();
          await release.promise;
        }
      }
      await route.fulfill({ json: { profile } });
    });
    await page.goto(worker.origin + "/channel-studio?channel=pof-usa");
    const field = page.getByRole("textbox", { name: "Description", exact: true });
    const save = page.getByRole("button", { name: "Save draft", exact: true });
    await expect(field).toHaveValue("Original");
    await field.fill("First edit");
    await save.click();
    await started.promise;
    await field.fill("Second edit");
    release.resolve();
    await expect(save).toBeEnabled();
    await expect(field).toHaveValue("Second edit");
    await save.click();
    await expect(save).toHaveText("Draft saved");
    await page.reload();
    await expect(field).toHaveValue("Second edit");
    assert.deepEqual(versions, [1, 2]);
  });
  for (const status of [200, 409, 500]) {
    await t.test(`delayed HTTP ${status}`, async (t) => {
      const context = await browser.newContext();
      t.after(() => context.close());
      await worker.configure(context, owner);
      const page = await context.newPage();
      const a = "pof-usa",
        b = "archon-firearms";
      const records = new Map(
        [a, b].map((slug) => [slug, { version: 1, draft: { description: slug } }]),
      );
      const started = Promise.withResolvers(),
        release = Promise.withResolvers();
      t.after(() => release.resolve());
      const writes = [];
      await page.route("**/channels/*/public-profile", async (route) => {
        const request = route.request();
        const slug = new URL(request.url()).pathname.split("/").at(-2);
        let record = records.get(slug);
        if (request.method() === "POST") {
          const { expectedVersion, description } = request.postDataJSON();
          writes.push({ slug, expectedVersion, description });
          if (slug === a) {
            started.resolve();
            await release.promise;
            if (status !== 200) return route.fulfill({ status, json: {} });
          }
          record = { version: expectedVersion + 1, draft: { description } };
          records.set(slug, record);
        }
        await route.fulfill({ json: { profile: record } });
      });
      await page.goto(worker.origin + "/channel-studio?channel=" + a);
      const field = page.getByRole("textbox", { name: "Description", exact: true });
      const save = page.getByRole("button", { name: "Save draft", exact: true });
      await expect(field).toHaveValue(a);
      await field.fill("A edit");
      await save.click();
      await started.promise;
      await page.getByRole("combobox", { name: "Channel", exact: true }).selectOption(b);
      await expect(field).toHaveValue(b);
      await field.fill("B edit");
      const response = page.waitForResponse(
        (r) => r.request().method() === "POST" && r.url().endsWith(a + "/public-profile"),
      );
      release.resolve();
      await (await response).finished();
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
      await expect(field).toHaveValue("B edit");
      await expect(field).toBeEditable();
      await expect(save).toHaveText("Save draft");
      await expect(save).toBeEnabled();
      await save.click();
      await expect(save).toHaveText("Draft saved");
      await page.reload();
      await expect(field).toHaveValue("B edit");
      assert.deepEqual(writes, [
        { slug: a, expectedVersion: 1, description: "A edit" },
        { slug: b, expectedVersion: 1, description: "B edit" },
      ]);
    });
  }
});
