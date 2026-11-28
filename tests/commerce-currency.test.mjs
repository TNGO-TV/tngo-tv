import assert from "node:assert/strict";
import test from "node:test";
import {
  LAUNCH_CURRENCY,
  LAUNCH_CURRENCY_FLAGS,
  GEO_CURRENCY_BY_COUNTRY,
  resolveVisitorCurrency,
  isAdaptivePricingEnabled,
  applyStripeAdaptivePricing,
  formatMoneyMinor,
  settlementCurrency,
  normalizeCurrency,
} from "../lib/domain/commerce-currency.ts";

test("launch settlement and visitor currency are USD", () => {
  assert.equal(LAUNCH_CURRENCY, "USD");
  assert.equal(settlementCurrency(), "USD");
  assert.equal(resolveVisitorCurrency({ countryCode: "ZA" }), "USD");
  assert.equal(resolveVisitorCurrency({ countryCode: "ZA", flags: LAUNCH_CURRENCY_FLAGS }), "USD");
  assert.equal(isAdaptivePricingEnabled(LAUNCH_CURRENCY_FLAGS), false);
});

test("geo map resolves when geoEnabled", () => {
  const flags = { geoEnabled: true, adaptivePricing: null };
  assert.equal(resolveVisitorCurrency({ countryCode: "ZA", flags }), "ZAR");
  assert.equal(resolveVisitorCurrency({ countryCode: "DE", flags }), "EUR");
  assert.equal(resolveVisitorCurrency({ countryCode: "XX", flags }), "USD");
  assert.equal(isAdaptivePricingEnabled(flags), true);
  assert.ok(GEO_CURRENCY_BY_COUNTRY.GB === "GBP");
});

test("adaptive pricing flag can be forced off while geo is on", () => {
  assert.equal(isAdaptivePricingEnabled({ geoEnabled: true, adaptivePricing: false }), false);
  assert.equal(isAdaptivePricingEnabled({ geoEnabled: false, adaptivePricing: true }), true);
});

test("applyStripeAdaptivePricing writes explicit enabled flag", () => {
  const off = applyStripeAdaptivePricing(new URLSearchParams(), LAUNCH_CURRENCY_FLAGS);
  assert.equal(off.get("adaptive_pricing[enabled]"), "false");
  const on = applyStripeAdaptivePricing(new URLSearchParams(), {
    geoEnabled: true,
    adaptivePricing: null,
  });
  assert.equal(on.get("adaptive_pricing[enabled]"), "true");
});

test("formatMoneyMinor and normalizeCurrency", () => {
  assert.equal(normalizeCurrency("usd"), "USD");
  assert.equal(normalizeCurrency("ZAR"), "ZAR");
  assert.equal(normalizeCurrency("nope"), "");
  assert.match(formatMoneyMinor(4950, "USD"), /\$49\.50|USD/);
});
