import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

// Read-only Tank contract fixture for the real signed-in dashboard Worker.
// It accepts only this run's synthetic subjects; application auth remains real.
export function dashboardAccountApi(subjects) {
  const allowed = new Set(subjects);
  const origin = "https://dashboard-tank.fixture.invalid";
  const appKey = randomBytes(24).toString("hex");
  return {
    origin,
    bindings: { TRIGGER_ACCOUNT_API_URL: origin, TRIGGER_ACCOUNT_API_APP_KEY: appKey },
    respond(request) {
      assert.equal(new URL(request.url).origin, origin);
      assert.equal(new URL(request.url).pathname, "/v1/trigger/sessions");
      assert.equal(request.method, "GET");
      assert.equal(request.headers.get("X-Trigger-App-Key"), appKey);
      assert.equal(request.headers.get("Origin"), null);
      assert.equal(request.headers.get("Accept"), "application/json");
      const authorization = request.headers.get("Authorization") ?? "";
      assert.match(authorization, /^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
      const [header, claims] = authorization
        .slice(7)
        .split(".")
        .slice(0, 2)
        .map((part) => JSON.parse(Buffer.from(part, "base64url").toString()));
      assert.equal(header.alg, "RS256");
      assert.ok(allowed.has(claims.sub), "Session subject must belong to this isolated run");
      return Response.json(
        {
          sessions: [
            {
              id: claims.sub + "_current",
              createdAt: null,
              lastActiveAt: null,
              expiresAt: null,
              device: "This browser",
              current: true,
            },
          ],
        },
        { headers: { "cache-control": "no-store" } },
      );
    },
  };
}
