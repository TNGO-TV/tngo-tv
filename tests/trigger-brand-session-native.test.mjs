import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { launchMediaBrowser } from "./support/browser.mjs";
import { startCheckerWorker } from "./helpers/trigger-page-worker.mjs";
import { publicBrandFixture } from "./browser/t5-local-brand.mjs";
import { followBrand } from "./browser/t5-social-interactions.mjs";

test("native brand Follow waits for asynchronous Trigger status and keeps real artwork readable", async (t) => {
  const ownerPage = {
    route: "/studio/invitations",
    fixture: "tests/fixtures/pages/brand-studio.sql",
  };
  const memberPage = {
    route: "/account",
    identity: { id: "fixture_follower", email: "follower@tngo.test" },
  };
  const worker = await startCheckerWorker(
    process.cwd(),
    [ownerPage, memberPage],
    {},
    { env: { IMAGES: { type: "images" } } },
  );
  t.after(() => worker.close());
  const browser = await launchMediaBrowser(chromium, worker.browserOptions);
  t.after(() => browser.close());
  const owner = await browser.newContext({
    baseURL: worker.origin,
    ignoreHTTPSErrors: true,
    serviceWorkers: "block",
  });
  await worker.configure(owner, ownerPage);
  const desk = await owner.newPage();
  await desk.goto("/studio/invitations");
  const neutral = Buffer.from(
    await desk.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#40565a";
      ctx.fillRect(0, 0, 1080, 1350);
      return canvas.toDataURL("image/png").split(",")[1];
    }),
    "base64",
  );
  const slug = await publicBrandFixture(desk, worker, neutral);
  const member = await browser.newContext({
    baseURL: worker.origin,
    ignoreHTTPSErrors: true,
    serviceWorkers: "block",
  });
  member.setDefaultTimeout(15000);
  await worker.configure(member, memberPage);
  await member.route("**/api/auth/session", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 250));
    await route.continue();
  });
  const page = await member.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addLocatorHandler(
    page.getByRole("button", { name: /I am 18 or older/ }),
    async (button) => {
      await button.click();
    },
  );
  const followReplies = [];
  page.on("response", async (response) => {
    if (new URL(response.url()).pathname.endsWith("/follow")) {
      followReplies.push({
        method: response.request().method(),
        status: response.status(),
        body: await response.json().catch(() => null),
      });
    }
  });
  try {
    await followBrand(page, slug);
  } catch (error) {
    console.log(
      JSON.stringify({
        followReplies,
        buttons: await page.getByRole("button").allTextContents(),
        errors,
      }),
    );
    throw error;
  }
  for (const slot of ["logo_on_light", "channel_hero"]) {
    const response = await worker.request(member).get(`/api/v1/brand-artwork/${slug}/${slot}`);
    assert.equal(response.status(), 200);
    assert.match(response.headers()["content-type"], /image/);
  }
  assert.deepEqual(errors, []);
});
