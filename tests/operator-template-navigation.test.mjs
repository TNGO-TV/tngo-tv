import test from "node:test";
import { chromium, expect } from "playwright/test";
import { startCheckerWorker } from "../scripts/figma-worker.mjs";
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
          if (audience === "academy") {
            const link = card.getByRole("link", { name: /Start in Course Studio/ });
            const [destination] = await Promise.all([
              context.waitForEvent("page"),
              link.click({ button: "middle" }),
            ]);
            await destination.waitForURL(worker.origin + "/course-studio?template=" + template.id);
            await expect(destination.locator("body")).not.toBeEmpty();
            await destination.close();
          }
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
    });
  }
});
