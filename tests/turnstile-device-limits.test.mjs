import { launchBrowser } from "./support/browser.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { load, studiosFixture } from "./helpers/studios-fixture.mjs";

const cases = [
  ["app/api/v1/tngo-enquiries/route.ts", "enquire"],
  ["app/api/v1/creator-onboarding/route.ts", "creator_application"],
  ["app/api/academy/instructor-applications/route.ts", "instructor_application"],
];
for (const [path, action] of cases)
  test(path + " verifies the form action before processing", async (t) => {
    const prior = process.env.TURNSTILE_SECRET_KEY;
    t.after(() => {
      if (prior === undefined) delete process.env.TURNSTILE_SECRET_KEY;
      else process.env.TURNSTILE_SECRET_KEY = prior;
    });
    process.env.TURNSTILE_SECRET_KEY = "fixture";
    const { verifyTurnstile } = await load("lib/server/turnstile.ts");
    const route = await load(path, { verifyTurnstile, requireSameOrigin: () => null });
    const request = new Request("https://tngo.tv/contact", {
      method: "POST",
      headers: { "cf-turnstile-response": "proof" },
    });
    let result = { success: true, action, hostname: "tngo.tv" };
    t.mock.method(globalThis, "fetch", async (url, init) => {
      assert.equal(url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
      assert.equal(init.body.get("response"), "proof");
      return Response.json(result);
    });
    assert.equal(await verifyTurnstile(request, action), null);
    for (const wrong of [{ action: "other" }, { hostname: "other.invalid" }, { success: false }]) {
      result = { success: true, action, hostname: "tngo.tv", ...wrong };
      const denied = await route.POST(request);
      assert.equal(denied.status, 403);
      assert.equal((await denied.json()).error, "BOT_CHECK_REQUIRED");
    }
    delete process.env.TURNSTILE_SECRET_KEY;
    assert.equal((await verifyTurnstile(request, action)).status, 503);
    assert.equal((await route.POST(request)).status, 503);
    assert.equal(await verifyTurnstile(new Request("http://localhost/contact"), action), null);
  });
test("device requests count across device IDs, cap streamed bytes, expire after ten minutes and isolate IPs", async () => {
  const f = await studiosFixture();
  try {
    const helpers = await load("lib/server/crypto.ts");
    const route = await load("app/api/v1/device-authorizations/route.ts", {
      ...helpers,
      getD1: () => f.db,
      apiError: (error, message, status = 400) => Response.json({ error, message }, { status }),
      requireSameOrigin: () => null,
    });
    const call = (body, ip) =>
      route.POST(
        new Request("https://tngo.tv/api/v1/device-authorizations", {
          method: "POST",
          headers: { "cf-connecting-ip": ip },
          body,
        }),
      );
    const payload = JSON.stringify({
      deviceId: "screen",
      platform: "web_tv",
      deviceTokenHash: "a".repeat(64),
    });
    assert.equal((await call(payload, "192.0.2.1")).status, 201);
    assert.equal((await call("x".repeat(2049), "192.0.2.1")).status, 413);
    for (let i = 2; i < 10; i++) assert.equal((await call("invalid", "192.0.2.1")).status, 400);
    assert.equal((await call(payload, "192.0.2.1")).status, 429);
    assert.equal((await call(payload, "192.0.2.2")).status, 201);
    f.raw.exec(
      "UPDATE device_authorizations SET expires_at='2000-01-01';UPDATE device_authorization_attempts SET requested_at=0",
    );
    assert.equal((await call(payload, "192.0.2.1")).status, 201);
    assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM device_authorizations").get().n, 1);
  } finally {
    f.raw.close();
  }
});

test("the shared field loads only with a site key, returns the widget token and resets it between attempts", async (t) => {
  const { build } = await import("esbuild");
  const { chromium } = await import("playwright");
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  for (const enabled of [false, true]) {
    const page = await browser.newPage();
    const bundle = await build({
      stdin: {
        contents: `
   import {createRoot} from "react-dom/client";
   import {botCheckMessage,TurnstileField,useTurnstile} from "./app/turnstile-field";
   window.botCheckMessage=botCheckMessage;
   const root=createRoot(document.querySelector("main"));
   function Form(){const verification=useTurnstile();return <><TurnstileField action="enquire" widget={verification.widget}/><button onClick={()=>{window.verificationHeaders=verification.headers();verification.reset();}}>Submit</button></>;}
   root.render(<Form/>);window.unmount=()=>root.unmount();
  `,
        loader: "tsx",
        resolveDir: process.cwd(),
      },
      jsx: "automatic",
      bundle: true,
      write: false,
      define: {
        "process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY": JSON.stringify(enabled ? "fixture-key" : ""),
        "process.env.NODE_ENV": '"production"',
      },
    });
    let loads = 0;
    await page.route("https://challenges.cloudflare.com/**", (r) => {
      loads++;
      return r.fulfill({
        contentType: "application/javascript",
        body: `
   window.turnstile={render(node,options){node.dataset.action=options.action;return "widget";},getResponse(){return "response";},reset(id){window.resetId=id;},remove(id){window.removedId=id;}};
  `,
      });
    });
    await page.setContent("<main></main>");
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    assert.equal(
      await page.evaluate(() => window.botCheckMessage("BOT_CHECK_REQUIRED")),
      "Please complete the verification and try again.",
    );
    assert.equal(
      await page.evaluate(() => window.botCheckMessage("VERIFICATION_REQUIRED")),
      undefined,
    );
    if (enabled) await page.waitForSelector('[data-action="enquire"]', { state: "attached" });
    await page.getByRole("button", { name: "Submit" }).click();
    assert.deepEqual(
      await page.evaluate(() => window.verificationHeaders),
      enabled ? { "cf-turnstile-response": "response" } : {},
    );
    await page.evaluate(() => window.unmount());
    if (enabled)
      assert.deepEqual(await page.evaluate(() => [window.resetId, window.removedId]), [
        "widget",
        "widget",
      ]);
    assert.equal(loads, enabled ? 1 : 0);
    await page.close();
  }
});
