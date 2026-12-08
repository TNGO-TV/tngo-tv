import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright";
import { launchBrowser } from "./support/browser.mjs";
import { publicWorker } from "./helpers/public-worker.mjs";

test("built Worker: onboarding starts at /academy/teach/onboarding", async (t) => {
  const runtime = await publicWorker(t);
  const start = await runtime.dispatchFetch("https://tngo.tv/academy/teach/onboarding", {
    headers: { accept: "text/html" },
    redirect: "manual",
  });
  assert.equal(start.status, 200);
  const html = await start.text();
  assert.match(html, /aria-label="Onboarding steps"/);
  assert.doesNotMatch(html.slice(html.indexOf("<main"), html.indexOf("</main>")), /figma/i);
  assert.match(html, /href="\/sign-up\?return_to=%2Facademy%2Fteach%2Fonboarding%2Fprofile"/);
  const account = await runtime.dispatchFetch("https://tngo.tv/academy/teach/onboarding/account", {
    headers: { accept: "text/html" },
    redirect: "manual",
  });
  assert.equal(account.status, 307);
  assert.equal(
    new URL(account.headers.get("location"), "https://tngo.tv").pathname,
    "/academy/teach/onboarding",
  );
  const profile = await runtime.dispatchFetch("https://tngo.tv/academy/teach/onboarding/profile", {
    headers: { accept: "text/html" },
    redirect: "manual",
  });
  assert.equal(profile.status, 200);
  assert.match(await profile.text(), /Teach on TNGO/);
});

test("each step has its own form: fields, Back, Save and continue, then Submit", async (t) => {
  const bundle = await build({
    stdin: {
      contents: `
        import {createRoot} from "react-dom/client";
        import {TeachOnboarding} from "./app/academy/teach/onboarding/teach-onboarding";
        const step = location.pathname.split("/").pop();
        createRoot(document.querySelector("main")).render(
          <TeachOnboarding step={step} account={{name:"Ada Fixture", email:"ada@example.test"}}/>);
      `,
      loader: "tsx",
      resolveDir: process.cwd(),
    },
    bundle: true,
    loader: { ".css": "empty" },
    write: false,
    jsx: "automatic",
    alias: { "next/navigation": "./tests/support/next-navigation-stub.mjs" },
    define: { "process.env": "{}", "process.env.NODE_ENV": '"production"' },
  });
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await page.route("https://tngo.tv/academy/teach/onboarding/*", (r) =>
    r.fulfill({ contentType: "text/html", body: "<main></main>" }),
  );
  const open = async (step) => {
    await page.goto("https://tngo.tv/academy/teach/onboarding/" + step);
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    await page
      .getByRole("heading", { name: step[0].toUpperCase() + step.slice(1), exact: true })
      .waitFor();
  };

  await open("profile");
  assert.equal(await page.getByText("Profile · Channel · Payouts · Review").isVisible(), false);
  for (const label of ["Display name", "Biography", "Location"])
    assert.equal(await page.getByLabel(label, { exact: true }).count(), 1, label);
  assert.equal(
    await page.getByRole("link", { name: "Back" }).getAttribute("href"),
    "/academy/teach/onboarding",
  );
  await page.getByLabel("Display name", { exact: true }).fill("Ada Fixture");
  await page.getByLabel("Biography", { exact: true }).fill("Range officer for ten years.");
  await page.getByRole("button", { name: "Save and continue" }).click();
  await page.waitForFunction(() => window.__pushed === "/academy/teach/onboarding/channel");
  const saved = await page.evaluate(() =>
    JSON.parse(sessionStorage.getItem("tngo.teach.onboarding")),
  );
  assert.equal(saved.displayName, "Ada Fixture");

  await open("review");
  assert.equal(await page.getByLabel("Display name", { exact: true }).inputValue(), "Ada Fixture");
  assert.equal(await page.getByLabel("Account", { exact: true }).inputValue(), "ada@example.test");
  assert.equal(await page.getByRole("button", { name: "Submit" }).count(), 1);
  assert.equal(await page.getByText("Connect Stripe").count(), 0);
  assert.deepEqual(pageErrors, []);
});
