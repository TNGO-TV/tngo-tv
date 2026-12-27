import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { checkTarget } from "./capture-passive-responses.mjs";

// Only numeric rule IDs, risk levels and counts leave the private scan directory.
// ZAP evidence, descriptions, URLs, cookies and response bodies never reach artifacts.
export function summarizeZap(report, scanStatus = 0, target = "local_build") {
  checkTarget(target);
  assert.ok(Number.isInteger(scanStatus) && scanStatus >= 0 && scanStatus <= 255);
  assert.ok(Array.isArray(report?.site) && report.site.length === 1, "Incomplete ZAP report");
  assert.deepEqual(report.site.map((s) => s["@name"]).sort(), ["https://tngo.tv"]);
  const alerts = [];
  for (const site of report.site) {
    assert.ok(Array.isArray(site.alerts));
    for (const alert of site.alerts) {
      assert.match(String(alert.pluginid), /^\d+$/);
      assert.match(String(alert.riskcode), /^[0-3]$/);
      assert.ok(Array.isArray(alert.instances) && alert.instances.length > 0);
      alerts.push({
        rule: Number(alert.pluginid),
        risk: Number(alert.riskcode),
        instances: alert.instances.length,
      });
    }
  }
  return {
    mode: "passive HAR import; no crawler or active scan",
    high: alerts.filter((a) => a.risk === 3).length,
    medium: alerts.filter((a) => a.risk === 2).length,
    target,
    scannerExitCode: scanStatus,
    passed: scanStatus === 0 && alerts.every((a) => a.risk < 2),
    alerts,
  };
}

export function verifyPassiveWebEvidence({
  summary,
  expectedCommit,
  maxAgeHours = 24,
  now = Date.now(),
} = {}) {
  if (!summary || typeof summary !== "object") {
    throw new Error("PASSIVE_WEB_EVIDENCE_MISSING");
  }
  if (
    !/^[a-f0-9]{40}$/.test(String(expectedCommit ?? "")) ||
    summary.commitSha !== expectedCommit
  ) {
    throw new Error("PASSIVE_WEB_COMMIT_MISMATCH");
  }
  if (summary.target !== "local_build") {
    throw new Error(
      "PASSIVE_WEB_TARGET_INVALID: release gate requires local_build passive evidence",
    );
  }
  if (
    summary.passed !== true ||
    summary.scannerExitCode !== 0 ||
    summary.high !== 0 ||
    summary.medium !== 0
  ) {
    throw new Error("PASSIVE_WEB_FINDINGS_REJECTED");
  }
  const assessedMs = Date.parse(String(summary.assessedAt ?? ""));
  const maxAgeMs = Math.max(1, Number(maxAgeHours)) * 60 * 60 * 1000;
  if (!Number.isFinite(assessedMs) || assessedMs > now + 60_000 || now - assessedMs > maxAgeMs) {
    throw new Error("PASSIVE_WEB_EVIDENCE_STALE");
  }
  return { passed: true, commitSha: expectedCommit, target: summary.target };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [, , input, output, scanStatus = "0", target = "local_build"] = process.argv;
    const summary = summarizeZap(
      JSON.parse(readFileSync(input, "utf8")),
      Number(scanStatus),
      target,
    );
    mkdirSync(output, { recursive: true });
    writeFileSync(join(output, "zap.json"), JSON.stringify(summary, null, 2) + "\n");
    const rows = summary.alerts.map((a) => `${a.rule} | ${a.risk} | ${a.instances}`).join("\n");
    const text = `ZAP passive assessment\nTarget: ${summary.target} | Scanner exit: ${summary.scannerExitCode}\nHigh: ${summary.high} | Medium: ${summary.medium} | Passed: ${summary.passed}\nRule | Risk (0–3) | Instances\n${rows}\nAnonymous fixed responses only; no authenticated coverage or full DAST certification.\n`;
    writeFileSync(join(output, "zap.md"), text);
    writeFileSync(
      join(output, "zap.html"),
      "<!doctype html><meta charset=utf-8><title>ZAP passive assessment</title><pre>" +
        text +
        "</pre>",
    );
    console.log(`ZAP passive assessment: High=${summary.high}, Medium=${summary.medium}`);
    if (!summary.passed) process.exitCode = 1;
  } catch {
    console.error("ZAP passive assessment missing or invalid; details redacted.");
    process.exitCode = 1;
  }
}
