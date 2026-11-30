import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright";
import { launchBrowser } from "./support/browser.mjs";

test("Create Story shows the frame's Story placeholder until a video is chosen", async (t) => {
  const bundle = await build({
    stdin: {
      contents: `
        import {createRoot} from "react-dom/client";
        import {StoryComposer} from "./app/social/story-composer";
        createRoot(document.querySelector("main")).render(
          <StoryComposer me={{id:"me", displayName:"Me"}}/>);
      `,
      loader: "tsx",
      resolveDir: process.cwd(),
    },
    bundle: true,
    loader: { ".css": "empty" },
    write: false,
    jsx: "automatic",
    define: { "process.env": "{}", "process.env.NODE_ENV": '"production"' },
  });
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await page.route("https://tngo.tv/social/stories/create", (r) =>
    r.fulfill({ contentType: "text/html", body: "<main></main>" }),
  );
  await page.route("https://tngo.tv/api/social/**", (r) =>
    r.fulfill({ json: { items: [], contacts: [], conversations: [] } }),
  );
  await page.goto("https://tngo.tv/social/stories/create");
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.getByRole("button", { name: "Upload" }).waitFor();

  assert.equal(await page.locator("video").count(), 0, "no empty player before a video");
  assert.equal(await page.locator("[data-placeholder-kind]").count(), 1);
  assert.equal(await page.getByPlaceholder("Position").count(), 1);
  assert.equal(await page.getByText("not shared yet").count(), 0);

  await page
    .locator('input[type="file"]')
    .setInputFiles(new URL("./fixtures/watch-playback.mp4", import.meta.url).pathname);
  await page.locator("video").waitFor({ state: "attached" });
  assert.deepEqual(pageErrors, []);
});
