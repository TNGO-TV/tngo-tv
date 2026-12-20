import assert from "node:assert/strict";
import { expect } from "playwright/test";
import {
  openChannelNavigation,
  closeChannelNavigation,
} from "./dashboard-hardening-navigation.mjs";

export async function checkChannelStudio(page, origin, request = page.request) {
  for (const path of ["/brand-access", "/studio/brand-access"]) {
    const response = await request.get(origin + path, { maxRedirects: 0 });
    assert.equal(response.status(), 404, path);
  }
  const response = await page.goto(origin + "/brand-studio?channel=archon-firearms", {
    waitUntil: "networkidle",
  });
  assert.equal(response.status(), 200);
  assert.equal(new URL(page.url()).pathname, "/channel-studio");
  assert.equal(new URL(page.url()).searchParams.get("channel"), "archon-firearms");
  const navigation = await openChannelNavigation(page);
  const title = page.getByText("TNGO Studio · Archon Firearms", { exact: true });
  await expect(title).toBeVisible();
  for (const name of await navigation.locator("button[aria-pressed]").allTextContents()) {
    await openChannelNavigation(page);
    const tab = navigation.getByRole("button", { name, exact: true });
    await tab.click();
    await openChannelNavigation(page);
    await expect(tab).toHaveAttribute("aria-pressed", "true");
    await closeChannelNavigation(page);
    await expect(title).toBeVisible();
  }
}
