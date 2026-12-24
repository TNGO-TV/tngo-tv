import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { publicWorker } from "./helpers/public-worker.mjs";
import { launchBrowser } from "./support/browser.mjs";

test("the newsletter strip sends the address once, to TNGO's sign-up page, and says what comes next", async (t) => {
  const worker = await publicWorker(t);
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const url = await worker.ready;
  await page.context().addCookies([{ name: "tngo_age", value: "1", url: String(url) }]);
  const sent = [];
  let status = 503;
  await page.route("https://app.tervory.com/**", (route) => {
    const request = route.request();
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (request.method() === "POST")
      sent.push({ url: request.url(), body: request.postDataJSON(), headers: request.headers() });
    return route.fulfill({ status, headers, json: {} });
  });
  await page.goto(new URL("/contact", url).href, { waitUntil: "networkidle" });
  const box = page.locator(".newsSignup");
  const send = box.getByRole("button", { name: "Sign me up" });

  assert.equal(await box.getByRole("heading").innerText(), "JOIN OUR NEWSLETTER");
  // TNGO's sign-up record in Trigger CRM quotes this heading and line as what each person agreed to: change both together.
  assert.equal(
    await box.locator(".newsSignupLead").innerText(),
    "For special promotions, latest releases and news from around the entire industry.",
  );
  await send.click();
  assert.equal(sent.length, 0, "an empty box sends nothing");
  await box.getByLabel("Your email address").fill("fan@example.test");
  await send.click();
  await box.getByRole("alert").waitFor();
  assert.match(await box.getByRole("alert").innerText(), /unavailable right now/);
  assert.equal(await box.getByLabel("Your email address").inputValue(), "fan@example.test");

  status = 200;
  await send.click();
  await box.getByRole("status").waitFor();
  assert.match(await box.getByRole("status").innerText(), /You’re on the list/);
  assert.doesNotMatch(await box.getByRole("status").innerText(), /email|inbox/i);
  assert.equal(sent.length, 2);
  assert.equal(sent[1].url, "https://app.tervory.com/join/tngo-tv/box");
  assert.deepEqual(sent[1].body, { email: "fan@example.test", website: "" });
  assert.equal(sent[1].headers.cookie, undefined);
  assert.equal(sent[1].headers.referer, undefined);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  await page.goto(new URL("/sign-up", url).href, { waitUntil: "networkidle" });
  assert.equal(await box.count(), 0, "the sign-up form has the only email field on its page");
  assert.equal(await page.locator(".legalFooter").count(), 1);
});
