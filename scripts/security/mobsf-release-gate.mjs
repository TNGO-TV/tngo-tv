import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function evaluateMobSF(report) {
  const appsec = report?.appsec;
  if (
    !Array.isArray(appsec?.high) ||
    !Number.isFinite(appsec?.security_score) ||
    appsec.security_score < 0 ||
    appsec.security_score > 100
  )
    throw new Error("MobSF did not return a valid static assessment");
  const high = appsec.high.length;
  const score = appsec.security_score;
  return { high, score, passed: high === 0 && score >= 85 };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [, , input, output] = process.argv;
    const result = evaluateMobSF(JSON.parse(readFileSync(input, "utf8")));
    mkdirSync(output, { recursive: true });
    writeFileSync(join(output, "summary.json"), JSON.stringify(result, null, 2) + "\n");
    writeFileSync(
      join(output, "summary.html"),
      "<!doctype html><meta charset=utf-8><title>MobSF static summary</title>" +
        "<h1>MobSF static summary</h1><p>High findings: " +
        result.high +
        " | Score: " +
        result.score +
        " | Passed: " +
        result.passed +
        "</p><p>Not a MASVS certification.</p>",
    );
    console.log("MobSF static policy:", result);
    if (!result.passed) process.exitCode = 2;
  } catch {
    console.error("MobSF static policy failed: missing or invalid report (details redacted)");
    process.exitCode = 1;
  }
}
