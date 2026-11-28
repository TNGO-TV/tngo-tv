import { launchBrowser } from "../support/browser.mjs";
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE ?? "playwright");
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const browser = await launchBrowser(chromium, {
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const results = [];
const folder = process.cwd() + "/docs/testing/evidence/T5-C";
await mkdir(folder, { recursive: true });
try {
  for (const width of [390, 1440, 1920]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } }),
      page = await context.newPage();
    page.setDefaultTimeout(30000);
    await page.addInitScript(() => sessionStorage.setItem("tngo-age-confirmed", "yes"));
    let release,
      uploads = 0,
      saves = [],
      hold = true;
    const pending = new Promise((r) => (release = r));
    const me = {
      id: "owner",
      name: "",
      type: "viewer",
      bio: "",
      verified: 0,
      onboarded: 1,
      privacy: "public",
    };
    await page.route("**/api/social/**", async (route) => {
      const req = route.request(),
        path = new URL(req.url()).pathname;
      if (path === "/api/social/me") return route.fulfill({ json: { profile: me, channels: [] } });
      if (path === "/api/social/images" && req.method() === "POST") {
        const n = ++uploads;
        if (hold) await pending;
        return route.fulfill({ json: { image: { id: "image-" + n } } });
      }
      if (path === "/api/social/flares" && req.method() === "POST") {
        const body = req.postDataJSON();
        saves.push(body);
        return route.fulfill({
          json: { flare: { ...body, id: "draft-id", version: saves.length } },
        });
      }
      return route.fulfill({ json: { items: [], stories: [] } });
    });
    await page.goto(
      (process.env.TNGO_BROWSER_ORIGIN ?? "http://127.0.0.1:4187") + "/social/create",
    );
    await page.getByRole("heading", { name: "Create Flare", exact: true }).waitFor();
    await page.getByRole("tab", { name: "View", exact: true }).click();
    assert.equal(
      await page.getByRole("tab", { name: "View", exact: true }).getAttribute("aria-selected"),
      "true",
    );
    await page.getByRole("tab", { name: "Create", exact: true }).click();
    assert.equal(
      await page
        .getByLabel("Visibility", { exact: true })
        .getByRole("button", { name: "Public", exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
    await page.getByRole("button", { name: "Followers", exact: true }).click();
    assert.equal(await page.getByRole("combobox").count(), 0);
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: folder + "/create-" + width + ".png", fullPage: true });
    const png = await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 80;
      c.height = 100;
      return c.toDataURL("image/png").split(",")[1];
    });
    await page
      .locator("input[type=file]")
      .first()
      .setInputFiles([
        { name: "one.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") },
        { name: "two.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") },
      ]);
    await page.getByRole("button", { name: "Select image 2", exact: true }).waitFor();
    await page.getByLabel("Alt text", { exact: true }).fill("First");
    await page.getByRole("button", { name: "Select image 2", exact: true }).click();
    await page.getByLabel("Alt text", { exact: true }).fill("Second");
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("fieldset")?.disabled === true);
    assert.equal(
      await page.getByRole("button", { name: "Move image 2 left", exact: true }).isDisabled(),
      true,
    );
    assert.equal(
      await page.getByRole("button", { name: "Remove image 1", exact: true }).isDisabled(),
      true,
    );
    assert.equal(await page.locator('.socialForm textarea[maxlength="500"]').isDisabled(), true);
    // Dispatch events directly as well: handlers must reject edits, not just rely on disabled buttons.
    await page.locator(".socialCrop").dispatchEvent("keydown", { key: "+" });
    await page
      .locator(".socialCrop")
      .dispatchEvent("pointerdown", { pointerId: 7, clientX: 50, clientY: 50 });
    await page
      .locator(".socialCrop")
      .dispatchEvent("pointermove", { pointerId: 7, clientX: 80, clientY: 80 });
    await page
      .locator(".socialImageStrip>div")
      .last()
      .evaluate((el) => {
        const transfer = new DataTransfer();
        transfer.setData("text/plain", "0");
        el.dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer: transfer }));
      });
    hold = false;
    release();
    await page.getByText("Draft saved", { exact: true }).waitFor();
    assert.equal(saves[0].visibility, "followers");
    assert.deepEqual(saves[0].images, [
      { id: "image-1", alt: "First" },
      { id: "image-2", alt: "Second" },
    ]);
    await page.getByRole("button", { name: "Move image 2 left", exact: true }).click();
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("fieldset")?.disabled === false);
    assert.deepEqual(saves[1].images, [
      { id: "image-2", alt: "Second" },
      { id: "image-1", alt: "First" },
    ]);
    assert.equal(uploads, 2);
    await page.getByRole("button", { name: "Remove image 2", exact: true }).click();
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("fieldset")?.disabled === false);
    assert.deepEqual(saves[2].images, [{ id: "image-2", alt: "Second" }]);
    await page.locator(".socialCrop").focus();
    await page.keyboard.press("+");
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("fieldset")?.disabled === false);
    assert.equal(uploads, 3);
    assert.deepEqual(saves[3].images, [{ id: "image-3", alt: "Second" }]);
    results.push({
      width,
      passed: true,
      checks: [
        "View/Create controls",
        "Public/Followers persistence",
        "delayed upload freezes reorder/remove/crop",
        "stable image/alt association after subsequent reorder and removal",
      ],
    });
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(folder + "/browser-results.json", JSON.stringify(results, null, 2));
}
console.log(JSON.stringify(results));
