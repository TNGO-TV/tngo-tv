import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  parseRangeCatalog,
  parseRangeManifest,
  planTotals,
  targetSheets,
} from "../lib/domain/on-the-range/pack.ts";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";
const { calculateRecord, emptyInput, bestResults } = await loadD1Module(
  "lib/domain/on-the-range/records.ts",
);
const { parReading, parDuration, proceduralTimeline } = await loadD1Module(
  "lib/domain/on-the-range/timer.ts",
);
import { rangeLinkId } from "../mobile/src/on-the-range/links.ts";
const raw = JSON.parse(readFileSync("public/range-pack/v1/library.json", "utf8"));
const catalog = parseRangeCatalog(raw);
const drill = (id) => catalog.drills.find((d) => d.id === id);
test("all supplied modules and loops, seven real Letter PDFs and manifest digests", () => {
  assert.equal(catalog.drills.length, 30);
  assert.equal(catalog.drills.filter((d) => d.track === "dry_fire").length, 10);
  assert.equal(catalog.dry_fire_auto_loops.length, 3);
  assert.equal(targetSheets.length, 7);
  const manifest = parseRangeManifest(
    JSON.parse(readFileSync("public/range-pack/manifest.json", "utf8")),
  );
  assert.equal(manifest.version, catalog.content_version);
  for (const a of manifest.assets) {
    const bytes = readFileSync("public" + a.path);
    assert.equal(bytes.length, a.bytes);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), a.sha256);
    if (a.path.endsWith(".pdf")) {
      assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
    }
  }
});
test("reject foreign manifest URLs, path traversal, duplicate IDs and malformed data", () => {
  const manifest = JSON.parse(readFileSync("public/range-pack/manifest.json", "utf8"));
  for (const path of [
    "https://other.invalid/asset.pdf",
    "/range-pack/v1/../secret.json",
    "/range-pack/v1/targets/a.png?x=1",
  ]) {
    const bad = structuredClone(manifest);
    bad.assets[0].path = path;
    assert.throws(() => parseRangeManifest(bad));
  }
  const bad = structuredClone(raw);
  bad.drills.push(bad.drills[0]);
  assert.throws(() => parseRangeCatalog(bad));
});
test("private manual scorecard validates the result and refuses incomplete dry-fire safety", () => {
  const live = drill("PST-01");
  const a = { ...emptyInput(live), time: 12, points: 90 };
  assert.equal(calculateRecord(live, a).value, 80);
  assert.throws(() => calculateRecord(live, { ...a, points: 101 }));
  const dry = drill("DF-PST-01");
  const input = { ...emptyInput(dry), hits: 8 };
  assert.throws(() => calculateRecord(dry, input));
  assert.equal(calculateRecord(dry, { ...input, dryAcknowledged: true }).eligible, true);
  assert.equal(calculateRecord(dry, { ...input, dryAcknowledged: true, hits: 7 }).eligible, false);
});
test("time-plus and hit factor use configured parameters, not UI-provided totals", () => {
  const d = drill("PST-02");
  assert.equal(calculateRecord(d, { ...emptyInput(d), time: 2, penalties: { C: 1 } }).value, 2.5);
  assert.throws(() => calculateRecord(d, { ...emptyInput(d), time: 2, penalties: { bogus: 1 } }));
  const h = drill("PST-05");
  assert.throws(() => calculateRecord(h, { ...emptyInput(h), time: 10, penalties: { A: 1 } }));
  assert.equal(calculateRecord(h, { ...emptyInput(h), time: 10, penalties: { A: 12 } }).value, 6);
});
test("planner sums budgets and clock handles repeat boundaries without fabricating shots", () => {
  const total = planTotals(catalog.drills, ["PST-01", "PST-02"]);
  assert.equal(total.rounds, 16);
  assert.ok(total.minutes > 0);
  assert.equal(parReading(0, 1000, 2, 500).phase, "standby");
  assert.equal(parReading(2000, 1000, 2, 500).phase, "active");
  assert.equal(parReading(3000, 1000, 2, 500).phase, "reset");
  assert.equal(parReading(3500, 1000, 2, 500).rep, 2);
  assert.equal(parReading(4500, 1000, 2, 500).phase, "complete");
  assert.ok(parDuration(drill("DF-PST-01"), "bronze", false) > 0);
  assert.equal(proceduralTimeline(drill("PRC-02"), "bronze").events.length, 0);
});
test("manual personal best excludes ineligible records", () => {
  const d = drill("PST-01");
  const input = { ...emptyInput(d), time: 8, points: 80 };
  const a = {
    id: "a",
    drillId: d.id,
    drillVersion: d.version,
    createdAt: "2026-01-01T00:00:00Z",
    gearId: null,
    source: "manual_entry",
    input,
    result: calculateRecord(d, input),
  };
  const b = { ...a, id: "b", result: { ...a.result, value: 90, eligible: false } };
  assert.equal(bestResults([a, b]).get(d.id).id, "a");
});
test("QR route accepts only the TNGO origin and exact module identifier", () => {
  assert.equal(rangeLinkId("https://tngo.tv/r/PST-01"), "PST-01");
  assert.equal(rangeLinkId("https://tngo.tv/r/DF-PST-01"), "DF-PST-01");
  assert.equal(rangeLinkId("https://tngo.tv/r/LOOP-PST"), "LOOP-PST");
  assert.equal(rangeLinkId("https://tngo.tv/r/DRYFIRE"), "DRYFIRE");
  for (const s of [
    "https://tngo.tv.other.invalid/r/PST-01",
    "https://tngo.tv/r/PST-01?redirect=bad",
    "https://tngo.tv/r/PST-01/extra",
    "http://tngo.tv/r/PST-01",
  ])
    assert.equal(rangeLinkId(s), null);
});
