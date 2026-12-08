import test from "node:test";
import { chromium, expect } from "playwright/test";
import { startCheckerWorker } from "../scripts/local-page-worker.mjs";
import { listStudioTemplates } from "../lib/domain/studio-templates/index.js";
import { launchBrowser } from "./support/browser.mjs";

test("the operator can open every template preview and follow each Academy destination", async (t) => {
  const owner = { route: "/studio/templates" };
  const worker = await startCheckerWorker(process.cwd(), [owner]);
  t.after(() => worker.close());
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  for (const width of [390, 1440, 1920]) {
    await t.test(String(width), async (t) => {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      t.after(() => context.close());
      await worker.configure(context, owner);
      const page = await context.newPage();
      const response = await page.goto(worker.origin + "/studio/templates");
      expect(response.status()).toBe(200);
      const workspace = page.locator("main.templateWorkspace");
      const tools = workspace.locator(".templateOperatorTools > summary");
      await tools.press("Enter");
      await expect(
        workspace.getByRole("navigation", { name: "Operations Studio areas" }),
      ).toBeVisible();
      await tools.press("Enter");
      const browse = workspace.locator(".templateBrowser > summary");
      await browse.press("Enter");
      for (const audience of ["creator", "brand", "academy"]) {
        const region = workspace.locator("#" + audience + "-templates");
        const area = region.locator("..").locator(":scope > summary");
        await area.press("Enter");
        for (const template of listStudioTemplates({ audience })) {
          const card = region.getByRole("article", { name: template.label, exact: true });
          const preview = card.locator("summary");
          await preview.press("Enter");
          await expect(card.getByRole("heading", { name: "Writing prompts" })).toBeVisible();
          await expect(
            workspace.locator(".templateRecord").filter({ hasText: template.label }),
          ).toBeVisible();
          await preview.press("Enter");
          await expect(card.getByRole("heading", { name: "Writing prompts" })).toBeHidden();
        }
        await area.press("Enter");
      }
      await browse.press("Enter");
      await expect(
        workspace.locator(".templateRecord").filter({ hasText: "Template · value" }),
      ).toHaveCount(3);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
      for (const template of listStudioTemplates({ audience: "academy" })) {
        await browse.press("Enter");
        await workspace.locator('.templateArea[data-audience="Academy"] > summary').press("Enter");
        const card = workspace.getByRole("article", { name: template.label, exact: true });
        const link = card.getByRole("link", { name: /Start in Course Studio/ });
        await link.press("Enter");
        await page.waitForURL(worker.origin + "/course-studio?template=" + template.id);
        await expect(
          page.getByRole("heading", { name: "Course Studio", exact: true }).first(),
        ).toBeVisible();
        expect(
          await page.evaluate(() => performance.getEntriesByType("navigation")[0]?.responseStatus),
        ).toBe(200);
        await page.goto(worker.origin + "/studio/templates");
      }
    });
  }
});
