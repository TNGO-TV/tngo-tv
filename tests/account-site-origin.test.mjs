import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

test("provider return links stay on tngo.tv except on the isolated test Worker", async () => {
  for (const [environment, expected] of [[undefined, "https://tngo.tv"], ["production", "https://tngo.tv"], ["TEST", "https://tngo.tv"], ["test", "https://tngotv.com"]]) {
    const stripe = await load("lib/server/stripe-academy.ts", { env: { TNGO_ENVIRONMENT: environment }, applyStripeAdaptivePricing: (body) => { body.set("adaptive_pricing[enabled]", "false"); return body; } });
    assert.equal(stripe.accountSiteOrigin(), expected, String(environment));
  }
});
