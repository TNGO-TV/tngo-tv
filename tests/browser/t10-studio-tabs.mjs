import assert from "node:assert/strict";
import test from "node:test";
import { chromium, expect } from "playwright/test";
import { startCheckerWorker } from "../helpers/trigger-page-worker.mjs";
import { launchBrowser } from "../support/browser.mjs";
import {
  openChannelNavigation,
  closeChannelNavigation,
} from "./dashboard-hardening-navigation.mjs";
import { AGE_COOKIE } from "../../scripts/acceptance/rendered-pages-rules.mjs";

const operationsHeadings = {
  Overview: "Operations overview",
  "Live Events": "Broadcast Studio",
  "Live Shopping": "Live Shopping",
  "Shop Hotspots": "Shop Hotspots",
  "Upload Media": "Official Channel Intake",
  "Review & Release": "Official Media Review",
  "Processing Health": "Processing health",
  "Brand Workspaces": "Brands",
  "Brand Packs": "Brand Onboarding Packs",
  "Brand Enquiries": "TNGO TV enquiries",
  "TNGO TV Enquiries": "TNGO TV enquiries",
  "Channel Permissions": "Channel access",
  "Brand Access": "Channel access",
  Invitations: "Invitations",
  Accounts: "Accounts & access",
  "Member Verification": "Member verification",
  "Social Moderation": "Social moderation",
  Advertising: "Advertising",
  Partners: "Partner messages",
  "Pre-rolls": "Pre-rolls",
  Settlements: "Creator settlements",
  Merchandise: "TNGO Product Studio",
  Academy: "Academy",
  Homepage: "Homepage Studio",
  Newsroom: "News",
  "Sporting Calendar": "Sporting calendar",
  Templates: "Templates",
};

const signatures = {
  Overview: { heading: "Your channel" },
  Content: { heading: "Manage media" },
  Submissions: { heading: "Captions" },
  Appearance: { heading: "Social profile links" },
  Distribution: { heading: "Connect accounts without exposing credentials." },
  Team: { heading: "Your access" },
  Analytics: { region: "Views" },
  "Zin.Zan": { text: "Zin.Zan product tagging for this channel is not ready yet." },
};

function toolBody(page, signature) {
  if (signature.region) return page.getByRole("region", { name: signature.region, exact: true });
  if (signature.text) return page.getByText(signature.text, { exact: true });
  return page.getByRole("heading", { name: signature.heading, exact: true });
}

test("an owner can navigate every Studio area and see only the selected tool", async (t) => {
  const owner = { route: "/studio" };
  const worker = await startCheckerWorker(process.cwd(), [owner]);
  t.after(() => worker.close());
  const browser = await launchBrowser(chromium, worker.browserOptions);
  t.after(() => browser.close());
  const width = Number(process.env.TNGO_RENDER_WIDTH ?? 1440);
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width, height: 900 },
  });
  await worker.configure(context, owner);
  await context.addCookies([{ name: AGE_COOKIE, value: "1", url: worker.origin }]);
  const page = await context.newPage();
  await page.goto(worker.origin + "/studio");
  await expect(page.getByRole("heading", { name: "Operations overview" })).toBeVisible();

  const menu = page.getByRole("button", { name: "Menu", exact: true });
  const operations = page.getByRole("navigation", {
    name: "Operations Studio areas",
    includeHidden: true,
  });
  async function openNavigation() {
    if ((await menu.isVisible()) && !(await operations.isVisible())) await menu.click();
    await expect(operations).toBeVisible();
  }
  await openNavigation();
  const links = await operations
    .getByRole("link")
    .evaluateAll((items) =>
      items.map((item) => ({ label: item.textContent.trim(), href: item.getAttribute("href") })),
    );
  assert.ok(links.length > 1);
  for (const { label, href } of links) {
    await openNavigation();
    await operations.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(worker.origin + href);
    assert.ok(operationsHeadings[label], `Missing page heading for ${label}`);
    await expect(page.locator("h1:visible")).toHaveText([operationsHeadings[label]]);
    await expect(operations.locator('[aria-current="page"]')).toHaveText(label);
    if (href !== "/studio") {
      await expect(page.getByRole("heading", { name: "Operations overview" })).toHaveCount(0);
    }
  }

  await page.goto(worker.origin + "/channel-studio?channel=archon-firearms");
  await expect(toolBody(page, signatures.Overview)).toBeVisible();
  const nav = await openChannelNavigation(page);
  const tabs = nav.locator("button[aria-pressed]");
  const names = await tabs.allTextContents();
  for (const required of Object.keys(signatures).filter((name) => name !== "Zin.Zan")) {
    assert.ok(names.includes(required), `Missing tab: ${required}`);
  }
  for (const name of [...names.slice(1), names[0]]) {
    await openChannelNavigation(page);
    const button = nav.getByRole("button", { name, exact: true });
    await button.click();
    await openChannelNavigation(page);
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(nav.locator('[aria-pressed="true"]')).toHaveCount(1);
    await closeChannelNavigation(page);
    await expect(toolBody(page, signatures[name])).toBeVisible();
    for (const [other, signature] of Object.entries(signatures)) {
      if (other !== name) await expect(toolBody(page, signature)).toHaveCount(0);
    }
  }
});
