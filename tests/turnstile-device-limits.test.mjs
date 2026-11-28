import test from "node:test";
import assert from "node:assert/strict";
import { load, studiosFixture } from "./helpers/studios-fixture.mjs";

const cases = [
  ["app/api/v1/tngo-enquiries/route.ts", "enquire"],
  ["app/api/v1/channels/[slug]/contact-enquiries/route.ts", "brand_contact"],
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
      assert.equal((await route.POST(request)).status, 403);
    }
    delete process.env.TURNSTILE_SECRET_KEY;
    assert.equal(await verifyTurnstile(request, action), null);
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
