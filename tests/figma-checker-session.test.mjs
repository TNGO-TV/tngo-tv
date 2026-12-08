import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chromium } from "playwright";
import { launchBrowser } from "./support/browser.mjs";
import { addCheckerFlareImage } from "../scripts/figma-flare-image.mjs";
import { startCheckerWorker } from "../scripts/figma-worker.mjs";
test("local checker sessions reach private pages and hydrate the mapped Social profile", async (t) => {
  const map = JSON.parse(await readFile("docs/figma/page-map.json", "utf8")).pages;
  const pages = Object.values(map).filter(
    ({ route }) =>
      /^\/(studio|social|channel-studio|course-studio|brand-studio)(?:\/|$)/.test(route) ||
      ["/account", "/account/community", "/account/templates", "/account/settings"].includes(route),
  );
  const server = await startCheckerWorker(process.cwd(), pages);
  t.after(() => server.close());
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  const guest = await browser.newContext();
  const denied = await guest.request.get(server.origin + "/api/studio/overview");
  assert.equal(denied.status(), 401);
  for (const mapping of pages) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      await server.configure(context, mapping);
      const page = await context.newPage();
      const target = new URL(mapping.checkPath ?? mapping.route, server.origin);
      const response = await page.goto(target.href, { waitUntil: "domcontentloaded" });
      assert.equal(response.status(), 200, mapping.route);
      assert.equal(new URL(page.url()).pathname, target.pathname, mapping.route);
      if (mapping.route === "/studio") {
        const owners = await context.request.get(server.origin + "/api/studio/owners", {
          headers: { origin: server.origin },
        });
        assert.equal(owners.status(), 200);
        assert.ok((await owners.json()).owners.some((row) => row.configured));
      }
      if (mapping.route === "/social/discover" || mapping.route === "/social") {
        const response = await context.request.get(server.origin + "/api/social/profiles");
        assert.equal(response.status(), 200);
        const { profiles } = await response.json();
        assert.equal(profiles.length, 5);
        assert.deepEqual(
          profiles.filter((profile) => profile.following).map((profile) => profile.id),
          mapping.route === "/social/discover" ? [] : ["figma_peer"],
        );
      }
      if (mapping.route === "/social/create") {
        assert.deepEqual(mapping.steps, [{ uploadFlareImage: true }]);
        const age = page.getByRole("button", { name: /^I am 18 or older/ });
        await page.waitForLoadState("networkidle");
        if (await age.isVisible()) await age.click();
        await addCheckerFlareImage(page);
        assert.equal(await page.getByText("1 of 10 pictures", { exact: true }).count(), 1);
      }
      if (mapping.route === "/social") {
        assert.equal(
          (await (await context.request.get(server.origin + "/api/social/me")).json()).profile?.id,
          "figma_me",
        );
        // The signed-in feed hydrates: its "Share a Flare" prompt only renders for a profile.
        await page.locator(".sx-composerPrompt").first().waitFor({ state: "attached" });
        assert.equal(
          (await context.request.get(server.origin + "/api/studio/overview")).status(),
          403,
        );
      }
    } finally {
      await context.close();
    }
  }
});
