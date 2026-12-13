import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_RIFLE_BUILD,
  RIFLE_PRESETS,
  buildPlayerBridgePayload,
  calibersForPlatform,
  decodeBuildCode,
  encodeBuildCode,
  resolveBuildSummary,
} from "../lib/domain/rifle-configurator.ts";
import { buildShopSitemapXml } from "../lib/domain/shop-seo.ts";
import { publicBrowsingPage } from "../lib/domain/public-browsing.ts";

test("rifle configurator computes pricing, member discount, loyalty points, weight, length, and player bridge payload", () => {
  const summary = resolveBuildSummary(DEFAULT_RIFLE_BUILD);
  assert.ok(summary.totalPriceMinor > 200000);
  assert.equal(summary.memberPriceMinor, Math.round(summary.totalPriceMinor * 0.9));
  assert.equal(summary.loyaltyPoints, Math.floor((summary.totalPriceMinor / 100) * 10));
  assert.ok(summary.totalWeightLbs > 8 && summary.totalWeightLbs < 25);
  assert.ok(summary.totalLengthIn > 35 && summary.totalLengthIn < 55);

  const payload = buildPlayerBridgePayload(DEFAULT_RIFLE_BUILD);
  assert.equal(payload.version, "1.0");
  assert.equal(payload.buildCode, summary.buildCode);
  assert.equal(payload.cerakoteHex, summary.finish.bodyHex);
  assert.equal(payload.accentHex, summary.finish.accentHex);
});

test("build codes round-trip cleanly and auto-normalize incompatible calibers on platform change", () => {
  for (const preset of RIFLE_PRESETS) {
    const code = encodeBuildCode(preset.config);
    const decoded = decodeBuildCode(code);
    assert.deepEqual(decoded, preset.config);
  }

  // Passing a bolt-only caliber with a gas-dmr platform falls back to a valid gas-dmr caliber
  const normalized = resolveBuildSummary({
    ...DEFAULT_RIFLE_BUILD,
    platformId: "gas-dmr",
    caliberId: "6mm-creedmoor-26",
  });
  const gasCaliberIds = calibersForPlatform("gas-dmr").map((c) => c.id);
  assert.ok(gasCaliberIds.includes(normalized.config.caliberId));
});

test("/shop/configurator is public, indexed in sitemap, rewritten on shop.tngo.tv, and uses safeJsonLd", () => {
  assert.equal(publicBrowsingPage("/shop/configurator"), true);
  assert.match(buildShopSitemapXml([]), /\/shop\/configurator<\/loc>/);

  const root = process.cwd();
  const workerSrc = fs.readFileSync(path.join(root, "worker/index.ts"), "utf8");
  assert.match(workerSrc, /url\.pathname === "\/configurator"/);

  const pageSrc = fs.readFileSync(path.join(root, "app/shop/configurator/page.tsx"), "utf8");
  assert.match(pageSrc, /safeJsonLd\(/);
  assert.doesNotMatch(pageSrc, /JSON\.stringify\(/);
});
