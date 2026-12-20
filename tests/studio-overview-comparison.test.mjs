import test from "node:test";
import { checkChannelStudio } from "./browser/t9-channel-studio.mjs";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright/test";
import { startCheckerWorker } from "./helpers/trigger-page-worker.mjs";
import { launchBrowser } from "./support/browser.mjs";
import { editStudioOverview } from "./support/studio-overview-comparison.mjs";

test("selected channel and unsaved Description determine the Overview comparison state", async (t) => {
  const map = JSON.parse(
    await readFile(new URL("../tests/fixtures/pages/routes.json", import.meta.url), "utf8"),
  );
  const owner = map.pages["/channel-studio"];
  const worker = await startCheckerWorker(process.cwd(), [owner]);
  t.after(() => worker.close());
  const browser = await launchBrowser(chromium, worker.browserOptions);
  t.after(() => browser.close());
  for (const width of [390, 1440, 1920]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    try {
      await worker.configure(context, owner);
      const page = await context.newPage();
      await checkChannelStudio(page, worker.origin, worker.request(context));
      for (const [channel, offersZinzan] of [
        ["local-other-brand", false],
        ["pof-usa", true],
      ]) {
        await page.goto(worker.origin + "/channel-studio?channel=" + channel);
        await editStudioOverview(page, channel, offersZinzan);
      }
    } finally {
      await context.close();
    }
  }
});
