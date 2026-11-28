import { launchBrowser } from "../support/browser.mjs";
// Run against Part A (SOCIAL_COMMUNITY_ENABLED=false); no live API writes.
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE ?? "playwright");
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
const browser = await launchBrowser(chromium, {
  args: ["--no-sandbox"],
});
try {
  for (const width of [390, 1440, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.addInitScript(() => sessionStorage.setItem("tngo-age-confirmed", "yes"));
    await page.route("**/api/social/**", (route) =>
      route.fulfill({
        json:
          new URL(route.request().url()).pathname === "/api/social/me"
            ? {
                profile: { id: "owner", name: "Zenas", type: "viewer", onboarded: 1 },
                channels: [],
              }
            : new URL(route.request().url()).pathname === "/api/social/flares/control"
              ? {
                  flare: {
                    id: "control",
                    profile_id: "owner",
                    name: "Zenas",
                    created_at: new Date().toISOString(),
                    images: [],
                    caption: "",
                    hit: 0,
                    miss: 0,
                    flip: 0,
                    saved: 0,
                    flipped: 0,
                    mine: null,
                    status: "published",
                  },
                }
              : { items: [], stories: [] },
      }),
    );
    await page.goto("http://127.0.0.1:4173/social/create");
    await page.getByRole("heading", { name: "Create Flare", exact: true }).waitFor();
    assert.equal(await page.locator('a[href="/social/notifications"]').count(), 0);
    assert.equal(
      await page.locator("span[aria-disabled=true]").filter({ hasText: "Notifications" }).count(),
      2,
    );
    await page.screenshot({
      path: process.cwd() + "/docs/testing/SOCIAL-REVIEW/create-a-" + width + ".png",
      fullPage: true,
    });
    await page.goto("http://127.0.0.1:4173/social/flares/control");
    await page.getByRole("heading", { name: "Flares", exact: true }).waitFor();
    await page.locator("span[aria-disabled=true]").filter({ hasText: "Reply" }).waitFor();
    assert.equal(await page.locator('a[href^="/social/comments/"]').count(), 0);
    await page.close();
  }
  await writeFile(
    process.cwd() + "/docs/testing/SOCIAL-REVIEW/part-a-dependency-check.json",
    JSON.stringify(
      {
        passed: true,
        widths: [390, 1440, 1920],
        check:
          "Dependent Notifications links render disabled without href; Reply is also verified disabled without a comments href on Flare detail. Part A is not independently journey-complete.",
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
