import { launchBrowser } from "../support/browser.mjs";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE ?? "playwright");
const browser = await launchBrowser(chromium, {
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const results = [];
try {
  for (const width of [390, 1440, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.addInitScript(() => sessionStorage.setItem("tngo-age-confirmed", "yes"));
    let read;
    await page.route("**/api/social/**", (route) => {
      const req = route.request(),
        path = new URL(req.url()).pathname;
      const profile = { id: "owner", name: "Zenas", type: "viewer", onboarded: 1 };
      if (path === "/api/social/me") return route.fulfill({ json: { profile, channels: [] } });
      if (path === "/api/social/notifications") {
        if (req.method() === "POST") {
          read = req.postDataJSON();
          return route.fulfill({ json: { ok: true } });
        }
        return route.fulfill({
          json: {
            notifications: [
              {
                id: "notice",
                actor_id: "owner",
                name: "Zenas",
                kind: "hit",
                target_type: "story",
                target_id: "story",
                created_at: new Date().toISOString(),
                read_at: null,
              },
            ],
          },
        });
      }
      if (path === "/api/social/stories/story")
        return route.fulfill({ status: 404, json: { error: "NOT_FOUND" } });
      return route.fulfill({ json: { stories: [], items: [] } });
    });
    await page.goto("http://127.0.0.1:4173/social/notifications");
    const view = page.getByRole("link", { name: "View", exact: true });
    await view.waitFor();
    assert.equal(await view.getAttribute("href"), "/social/stories/story");
    await view.click();
    await page.waitForURL("**/social/stories/story");
    await page.getByRole("heading", { name: "Stories", exact: true }).waitFor();
    assert.deepEqual(read, { id: "notice" });
    results.push({
      width,
      passed: true,
      check: "Story notification marks own notice read and opens Story route, not Flare",
    });
    await page.close();
  }
} finally {
  await browser.close();
  await writeFile(
    "docs/testing/SOCIAL-REVIEW/notification-destination.json",
    JSON.stringify(results, null, 2),
  );
}
console.log(JSON.stringify(results));
