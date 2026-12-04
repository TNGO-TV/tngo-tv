import { launchBrowser } from "../support/browser.mjs";
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE ?? "playwright");
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { load } from "../helpers/studios-fixture.mjs";
const { COMMUNITY_INTERESTS } = await load("lib/domain/community-profile.ts"),
  folder = "docs/testing/evidence/T5-A";
await mkdir(folder, { recursive: true });
const browser = await launchBrowser(chromium, { args: ["--no-sandbox"] }),
  checks = [];
try {
  for (const width of [390, 1440, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.addInitScript(() => sessionStorage.setItem("tngo-age-confirmed", "yes"));
    const profile = { id: "viewer", name: "", type: "viewer", status: "active", onboarded: 1 };
    let requested = [];
    await page.route("**/api/social/**", (route) => {
      const url = new URL(route.request().url());
      requested.push(url.pathname + url.search);
      return route.fulfill({
        json: url.pathname.endsWith("/me")
          ? { profile, channels: [] }
          : url.pathname === "/api/social/profiles/viewer"
            ? { profile, courses: [], items: [] }
            : url.pathname === "/api/social/profiles/other"
              ? { profile: { ...profile, id: "other" }, courses: [], items: [] }
              : url.pathname === "/api/social/onboarding"
                ? { interests: COMMUNITY_INTERESTS, selected: [], profiles: [] }
                : { items: [], stories: [], profiles: [] },
      });
    });
    await page.goto(
      (process.env.TNGO_BROWSER_ORIGIN ?? "http://127.0.0.1:4185") + "/social/profiles/viewer",
      { waitUntil: "networkidle", timeout: 120000 },
    );
    for (const [tab, resource] of [
      ["Films", "media?kind=films"],
      ["Stories", "media?kind=stories"],
      ["Followers", "connections?mode=followers"],
      ["Following", "connections?mode=following"],
    ]) {
      const response = page.waitForResponse((r) =>
        r.url().endsWith("/api/social/profiles/viewer/" + resource),
      );
      await page.getByRole("button", { name: tab, exact: true }).click();
      await response;
      await page.getByRole("heading", { name: tab, exact: true }).waitFor();
      await page.locator(".socialLoading").waitFor({ state: "hidden" });
      assert.ok(requested.includes("/api/social/profiles/viewer/" + resource));
      await page.screenshot({
        path: `${folder}/profile-${tab.toLowerCase()}-${width}.png`,
        fullPage: true,
      });
    }
    await page.goto(
      (process.env.TNGO_BROWSER_ORIGIN ?? "http://127.0.0.1:4185") + "/social/profiles/other",
      { waitUntil: "networkidle" },
    );
    assert.deepEqual(
      await page
        .locator(".socialFollowControls>button,.socialFollowControls>button+button")
        .allTextContents(),
      ["Follow", "Message", "Report"],
    );
    await page.getByRole("button", { name: "Report", exact: true }).click();
    const blocked = page.waitForRequest((r) => r.url().endsWith("/profiles/other/block"));
    await page.getByRole("dialog").getByRole("button", { name: "Block", exact: true }).click();
    assert.deepEqual((await blocked).postDataJSON(), { on: true });
    await page.waitForURL((url) => url.pathname === "/social");
    if (width === 1920) {
      await page.goto(
        (process.env.TNGO_BROWSER_ORIGIN ?? "http://127.0.0.1:4185") + "/social/onboarding",
        { waitUntil: "networkidle" },
      );
      const boxes = page.getByRole("checkbox");
      await boxes.first().focus();
      await page.keyboard.press("Enter");
      assert.equal(await boxes.first().isChecked(), true);
      await page.keyboard.press("ArrowDown");
      assert.equal(await boxes.nth(1).evaluate((el) => el === document.activeElement), true);
    }
    checks.push({
      width,
      profileTabsUseScopedEndpoints: true,
      figmaProfileActionsAndBlockDialog: true,
      tvCheckboxEnterAndArrows: width === 1920,
    });
    await page.close();
  }
} finally {
  await browser.close();
  await writeFile(folder + "/profile-control-results.json", JSON.stringify(checks, null, 2));
}
