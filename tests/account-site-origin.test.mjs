import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

test("provider return links always stay on tngo.tv", async () => {
  const stripe = await load("lib/server/stripe-academy.ts", {
    env: {},
    applyStripeAdaptivePricing: (body) => {
      body.set("adaptive_pricing[enabled]", "false");
      return body;
    },
  });
  assert.equal(stripe.accountSiteOrigin(), "https://tngo.tv");
});
