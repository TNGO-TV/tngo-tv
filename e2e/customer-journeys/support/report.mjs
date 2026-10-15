import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const secretPattern = /\b(?:pk|sk|rk)_(?:test|live)_[A-Za-z0-9]+|whsec_[A-Za-z0-9]+/g;
const emailPattern = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

/** @param {string} value */
export function redact(value) {
  return String(value ?? "").replace(secretPattern, "[redacted]").replace(emailPattern, "[redacted-email]");
}

/**
 * @param {unknown} report
 * @param {Array<{ title: string, status: string, message: string }>} cases
 * @param {Array<{ title: string, duration: number }>} steps
 * @param {string} [titlePrefix]
 */
function walkSuite(report, cases, steps, titlePrefix = "") {
  if (!report || typeof report !== "object") return;
  const suite = /** @type {{ title?: string, specs?: unknown[], suites?: unknown[] }} */ (report);
  const prefix = [titlePrefix, suite.title].filter(Boolean).join(" › ");
  for (const spec of suite.specs ?? []) {
    const item = /** @type {{ title?: string, tests?: Array<{ results?: Array<{ status?: string, duration?: number, error?: { message?: string }, errors?: Array<{ message?: string }>, steps?: unknown[] }> }> }} */ (spec);
    const title = [prefix, item.title].filter(Boolean).join(" › ");
    for (const test of item.tests ?? []) {
      const result = test.results?.at(-1);
      if (!result) continue;
      const message = result.error?.message || result.errors?.map((error) => error.message).filter(Boolean).join("\n") || "";
      cases.push({ title, status: result.status || "unknown", message });
      collectSteps(result.steps, title, steps);
      if (!result.steps?.length && Number.isFinite(result.duration)) {
        steps.push({ title, duration: result.duration });
      }
    }
  }
  for (const child of suite.suites ?? []) walkSuite(child, cases, steps, prefix);
}

/**
 * @param {unknown[] | undefined} nodes
 * @param {string} testTitle
 * @param {Array<{ title: string, duration: number }>} steps
 */
function collectSteps(nodes, testTitle, steps) {
  for (const node of nodes ?? []) {
    const step = /** @type {{ title?: string, duration?: number, steps?: unknown[] }} */ (node);
    if (Number.isFinite(step.duration)) {
      steps.push({ title: `${testTitle} › ${step.title || "step"}`, duration: step.duration });
    }
    collectSteps(step.steps, testTitle, steps);
  }
}

/**
 * @param {unknown[]} reports
 */
export function summarizeSoak(reports) {
  const cases = [];
  const steps = [];
  for (const report of reports) {
    if (report && typeof report === "object" && Array.isArray(/** @type {{ suites?: unknown[] }} */ (report).suites)) {
      for (const suite of /** @type {{ suites: unknown[] }} */ (report).suites) walkSuite(suite, cases, steps);
    } else {
      walkSuite(report, cases, steps);
    }
  }
  const passed = cases.filter((item) => item.status === "passed").length;
  const skipped = cases.filter((item) => item.status === "skipped").length;
  const failed = cases.length - passed - skipped;
  const finished = passed + failed;
  const passRate = finished === 0 ? null : passed / finished;
  const slowestSteps = [...steps].sort((left, right) => right.duration - left.duration).slice(0, 10);
  const failures = cases
    .filter((item) => item.status !== "passed" && item.status !== "skipped")
    .slice(0, 50)
    .map((item) => ({ title: item.title, status: item.status, message: redact(item.message).slice(0, 500) }));
  return { passed, failed, skipped, finished, passRate, slowestSteps, failures };
}

/**
 * @param {string[]} paths
 */
export function loadReportFiles(paths) {
  /** @type {unknown[]} */
  const reports = [];
  for (const entry of paths) {
    const absolute = resolve(entry);
    const stats = statSync(absolute);
    const files = stats.isDirectory()
      ? readdirSync(absolute).filter((name) => name.endsWith(".json")).map((name) => join(absolute, name))
      : [absolute];
    for (const file of files) {
      if (file.endsWith("summary.json")) continue;
      reports.push(JSON.parse(readFileSync(file, "utf8")));
    }
  }
  return reports;
}

function isDirectRun() {
  const entry = process.argv[1];
  return Boolean(entry) && import.meta.url === pathToFileURL(resolve(entry)).href;
}

if (isDirectRun()) {
  const reports = loadReportFiles(process.argv.slice(2));
  const summary = summarizeSoak(reports);
  const output = process.env.SOAK_SUMMARY_PATH;
  if (output) writeFileSync(output, `${JSON.stringify(summary, null, 2)}\n`);
  console.log(`SOAK_REPORT ${JSON.stringify(summary)}`);
  if (summary.finished === 0 || summary.failed > 0 || summary.passRate === null || summary.passRate < 0.999) {
    process.exitCode = 1;
  }
}
