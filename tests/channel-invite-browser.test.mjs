import test from "node:test";
import { chromium } from "playwright";
import { startCheckerWorker } from "./helpers/trigger-page-worker.mjs";
import { launchBrowser } from "./support/browser.mjs";
import { AGE_COOKIE } from "../scripts/acceptance/rendered-pages-rules.mjs";
import { channelEditorRun } from "./browser/t8-channel-invite.mjs";

test("Channel Studio Team grants editor access only to the invited channel", async (t) => {
  const owner = { route: "/studio" };
  const editor = {
    route: "/channel-access",
    identity: { id: "fixture_editor", email: "editor@tngo.test" },
  };
  const worker = await startCheckerWorker(process.cwd(), [owner, editor]);
  t.after(() => worker.close());
  const browser = await launchBrowser(chromium, worker.browserOptions);
  t.after(() => browser.close());
  const pages = await Promise.all(
    [owner, editor].map(async (identity) => {
      const context = await browser.newContext();
      await worker.configure(context, identity);
      await context.addCookies([{ name: AGE_COOKIE, value: "1", url: worker.origin }]);
      return context.newPage();
    }),
  );
  await channelEditorRun(
    pages[0],
    pages[1],
    worker.origin,
    editor.identity.email,
    "trigger:user_fixtureeditor",
    (page) => worker.request(page.context()),
  );
});
