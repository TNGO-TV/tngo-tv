import { expect } from "playwright/test";

// Exercise the same drawer control an operator uses; hidden desktop tabs do not count.
export async function openChannelNavigation(page) {
  await page.waitForLoadState("networkidle");
  const menu = page.getByRole("button", { name: "Open workspace menu", exact: true });
  if (await menu.isVisible()) {
    const dialog = page.locator("dialog.execDrawer");
    if (!(await dialog.isVisible())) await menu.click();
    await expect(dialog).toBeVisible();
    const navigation = dialog.getByRole("navigation", { name: "Studio areas" });
    await expect(navigation).toBeVisible();
    return navigation;
  }
  const navigation = page.getByRole("navigation", { name: "Studio areas" });
  await expect(navigation).toBeVisible();
  return navigation;
}

export async function closeChannelNavigation(page) {
  const dialog = page.locator("dialog.execDrawer");
  if (await dialog.isVisible()) {
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
  }
}
