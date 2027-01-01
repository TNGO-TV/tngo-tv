import assert from "node:assert/strict";
import test from "node:test";
import { assessReleaseReadiness } from "../scripts/acceptance/release-readiness.mjs";
test("a successful development walkthrough cannot authorize missing production identity configuration", () => {
  const result = assessReleaseReadiness({
    production: { productionInstanceId: null, complete: false },
    browserChecksPassed: true,
  });
  assert.equal(result.readyForActivation, false);
  assert.ok(result.missing.includes("productionInstance"));
  assert.ok(result.missing.includes("explicitOwnerBinding"));
});
test("release requires the intended verified domain, hosted keys and explicit production owner", () => {
  const ready = {
    production: { productionInstanceId: "ins_fixture", domain: "tngo.tv", complete: true },
    hostedKeys: [
      "TRIGGER_CUSTOMER_ISSUER",
      "TRIGGER_CUSTOMER_CLIENT_ID",
      "TRIGGER_CUSTOMER_ORG_ID",
      "TRIGGER_OWNER_SUBJECTS",
    ],
    hostedTriggerMode: "live",
    hostedInstanceMatches: true,
    productionOwnerBound: true,
    browserChecksPassed: true,
  };
  assert.equal(assessReleaseReadiness(ready).readyForActivation, true);
  assert.equal(
    assessReleaseReadiness({ ...ready, production: { ...ready.production, domain: "www.tngo.tv" } })
      .readyForActivation,
    false,
  );
  assert.equal(
    assessReleaseReadiness({
      ...ready,
      production: { ...ready.production, domain: "tngo.tv.evil.example" },
    }).readyForActivation,
    false,
  );
  assert.equal(
    assessReleaseReadiness({
      ...ready,
      production: { ...ready.production, domain: "other.example" },
    }).readyForActivation,
    false,
  );
  assert.equal(
    assessReleaseReadiness({ ...ready, productionOwnerBound: false }).readyForActivation,
    false,
  );
  assert.equal(
    assessReleaseReadiness({ ...ready, hostedTriggerMode: "test" }).readyForActivation,
    false,
  );
});
