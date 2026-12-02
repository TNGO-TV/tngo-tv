import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright";
import { launchBrowser } from "./support/browser.mjs";

test("the feed draws the main-file frame: Social menu, Flares with their actions, Comments off", async (t) => {
  const bundle = await build({
    stdin: {
      contents: `
        import {createRoot} from "react-dom/client";
        import {FeedFrame} from "./app/social/social-frames";
        createRoot(document.querySelector("main")).render(
          <FeedFrame me={{id:"me", displayName:"Me"}}/>);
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
  await page.route("https://tngo.tv/social", (r) =>
    r.fulfill({ contentType: "text/html", body: "<main></main>" }),
  );
  const asked = [];
  const reactions = [];
  const flare = (id, caption, extra = {}) => ({
    id,
    version: 1,
    profile_id: "peer",
    name: "Alpine Arms",
    type: "creator",
    caption,
    images: [],
    status: "published",
    created_at: "2026-11-08T06:00:00Z",
    hit: 0,
    miss: 0,
    flip: 0,
    ...extra,
  });
  await page.route("https://tngo.tv/api/social/**", (r) => {
    const url = new URL(r.request().url());
    asked.push(url.pathname + url.search);
    if (r.request().method() === "POST") {
      reactions.push(url.pathname + " " + r.request().postData());
      return r.fulfill({ json: { flare: flare("f1", "First group", { hit: 1, mine: "hit" }) } });
    }
    if (url.pathname === "/api/social/feed")
      return r.fulfill({
        json: { items: [flare("f1", "First group"), flare("f2", "Cleaning kit", { hit: 3 })] },
      });
    return r.fulfill({ json: { stories: [], items: [] } });
  });
  await page.goto("https://tngo.tv/social");
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.getByText("First group", { exact: true }).waitFor();

  // The feed is the people you follow (Discover has its own page in the Social menu).
  assert.ok(asked.includes("/api/social/feed?mode=following"), asked.join(" "));
  assert.ok(asked.includes("/api/social/stories?mode=following"), asked.join(" "));
  for (const [name, href] of [
    ["Feed", "/social"],
    ["Discover", "/social/discover"],
    ["Notifications", "/social/notifications"],
    ["Bunker", "/social/bunker"],
    ["Profile", "/social/profiles/me"],
    ["New Flare", "/social/create"],
  ])
    assert.equal(
      await page.getByRole("link", { name, exact: true }).first().getAttribute("href"),
      href,
      name,
    );
  assert.equal(
    await page.getByRole("link", { name: "First group", exact: true }).getAttribute("href"),
    "/social/flares/f1",
  );
  assert.equal(await page.getByRole("button", { name: "Hit 3" }).count(), 1);
  assert.equal(
    await page.getByRole("link", { name: "Reply" }).first().getAttribute("href"),
    "/social/comments/f1",
  );
  await page.getByRole("button", { name: "Hit", exact: true }).first().click();
  await page.getByRole("button", { name: "Hit 1" }).waitFor();
  assert.deepEqual(reactions, ['/api/social/flares/f1/reaction {"action":"hit","on":true}']);

  // Comments belong to an open Flare: the box and its buttons are switched off here.
  assert.equal(await page.getByLabel("Comment", { exact: true }).isDisabled(), true);
  assert.equal(await page.getByRole("button", { name: "Post comment" }).isDisabled(), true);
  assert.equal(await page.getByRole("button", { name: "Report" }).isDisabled(), true);

  // Search filters the Flares.
  await page.getByLabel("Search", { exact: true }).fill("cleaning");
  await page.getByText("First group", { exact: true }).waitFor({ state: "detached" });
  assert.equal(await page.getByText("Cleaning kit", { exact: true }).count(), 1);
  await page.setViewportSize({ width: 390, height: 844 });
  const bottomBar = page.locator('[data-figma-node="510:16495"]');
  await bottomBar.waitFor();
  assert.deepEqual(
    await bottomBar
      .getByRole("link")
      .evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
    [
      "/social",
      "/social/discover",
      "/social/create",
      "/social/notifications",
      "/social/profiles/me",
    ],
  );
  assert.deepEqual(pageErrors, []);
});
