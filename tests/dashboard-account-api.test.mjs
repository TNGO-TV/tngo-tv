import test from "node:test";
import assert from "node:assert/strict";
import { dashboardAccountApi } from "./support/dashboard-account-api.mjs";
import { isolatedTriggerIssuer } from "./support/trigger-identity-fixture.mjs";

test("dashboard Tank fixture requires the isolated member and app headers and is read-only", async () => {
  const fixture = dashboardAccountApi(["fixture_member"]);
  const issuer = isolatedTriggerIssuer(["fixture_member", "fixture_other"]);
  const request = (changes = {}) =>
    new Request(fixture.origin + (changes.path ?? "/v1/trigger/sessions"), {
      method: changes.method ?? "GET",
      headers: {
        "X-Trigger-App-Key": fixture.bindings.TRIGGER_ACCOUNT_API_APP_KEY,
        Authorization: "Bearer " + issuer.token(changes.subject ?? "fixture_member"),
        Accept: "application/json",
        ...changes.headers,
      },
    });
  const response = fixture.respond(request());
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), {
    sessions: [
      {
        id: "fixture_member_current",
        createdAt: null,
        lastActiveAt: null,
        expiresAt: null,
        device: "This browser",
        current: true,
      },
    ],
  });
  for (const changes of [
    { subject: "fixture_other" },
    { method: "DELETE" },
    { path: "/v1/trigger/accounts/me" },
    { headers: { "X-Trigger-App-Key": "wrong" } },
    { headers: { Origin: "https://tngo.tv" } },
    { headers: { Authorization: "Bearer invalid" } },
    { headers: { Accept: "text/html" } },
  ])
    assert.throws(() => fixture.respond(request(changes)));
});
