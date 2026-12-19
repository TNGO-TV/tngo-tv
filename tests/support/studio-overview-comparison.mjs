import assert from "node:assert/strict";
import { expect } from "playwright/test";
import {
  openChannelNavigation,
  closeChannelNavigation,
} from "../browser/dashboard-hardening-navigation.mjs";

// Enter the owner-approved state through the same fields an operator uses.
export async function editStudioOverview(page, channel, offersZinzan) {
  const picker = page.getByRole("combobox", { name: "Channel", exact: true });
  await expect(picker).toHaveValue(channel);
  const name = (await picker.locator("option:checked").textContent()).trim();
  assert.ok(name);
  await expect(page.getByRole("textbox", { name: "Channel name", exact: true })).toHaveValue(name);
  const description = page.getByRole("textbox", { name: "Description", exact: true });
  const save = page.getByRole("button", { name: "Save draft", exact: true });
  await expect(description).toBeEditable();
  await expect(description).not.toHaveValue("");
  await expect(save).toBeDisabled();
  await description.fill("");
  await description.blur();
  await expect(save).toBeEnabled();
  await openChannelNavigation(page);
  await expect(page.getByRole("button", { name: "Zin.Zan", exact: true })).toHaveCount(
    offersZinzan ? 1 : 0,
  );
  await closeChannelNavigation(page);
}
