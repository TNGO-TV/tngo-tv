import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const siteId = "appgprj_6a8c3d1418188191a3467d4d3b44d2b5";
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const runtimeTemporaryDirectory = join(projectRoot, ".sites-runtime", "tmp");

export function assertSiteIdentity(hosting) {
  if (hosting?.project_id !== siteId || hosting?.d1 !== "DB" || hosting?.r2 !== "BUCKET") {
    throw new Error("This check must run against the existing TNGO Site with DB and BUCKET bindings.");
  }
}

// Defaults suit the shared VPS. CI runners may raise them through these variables.
export function testConcurrency(environment = process.env) {
  const value = Number(environment.TNGO_TEST_CONCURRENCY ?? 2);
  return Number.isInteger(value) && value >= 1 && value <= 16 ? value : 2;
}

export function testTimeoutMs(environment = process.env) {
  const value = Number(environment.TNGO_TEST_TIMEOUT_MS ?? 600_000);
  return Number.isInteger(value) && value >= 60_000 && value <= 2_400_000 ? value : 600_000;
}

export function validationSteps(testFiles, environment = {}) {
  if (testFiles.length === 0) throw new Error("No test files found; refusing an empty test run.");
  return [
    { name: "Type-check", args: ["node_modules/typescript/bin/tsc", "--noEmit", "--incremental", "false"], timeout: 120_000 },
    { name: "Lint", args: ["node_modules/eslint/bin/eslint.js", ".", "--ignore-pattern", "dist", "--ignore-pattern", ".next", "--ignore-pattern", ".sites-runtime", "--ignore-pattern", ".wrangler"], timeout: 120_000 },
    { name: "Production build", args: ["node_modules/vinext/dist/cli.js", "build"], timeout: 180_000 },
    // Bound test-file workers on the shared VPS. The larger suite retains a hard ten-minute deadline.
    { name: "Tests", args: ["--test", "--import=./tests/support/odoo-enabled-for-tests.mjs", `--test-concurrency=${testConcurrency(environment)}`, ...testFiles], timeout: testTimeoutMs(environment) },
  ];
}

export function runSteps(steps, execute) {
  for (const step of steps) {
    console.log(`\n[TNGO] ${step.name}`);
    const result = execute(step);
    if (result.error) throw new Error(`${step.name} could not finish: ${result.error.message}`);
    if (result.signal || result.status !== 0) {
      throw new Error(`${step.name} failed (${result.signal || `exit ${result.status}`}).`);
    }
  }
}

export function executionOptions(step, environment = process.env) {
  return {
    cwd: projectRoot,
    stdio: "inherit",
    shell: false,
    windowsHide: true,
    timeout: step.timeout,
    killSignal: "SIGKILL",
    env: { ...environment, TMPDIR: environment.TMPDIR || runtimeTemporaryDirectory, WRANGLER_WRITE_LOGS: "false", WRANGLER_LOG_PATH: join(projectRoot, ".sites-runtime", "wrangler", "logs") },
  };
}

function main() {
  assertSiteIdentity(JSON.parse(readFileSync(join(projectRoot, ".openai/hosting.json"), "utf8")));
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 13)) throw new Error("Node.js 22.13+ is required for cloud checks.");
  const testFiles = readdirSync(join(projectRoot, "tests"))
    .filter((name) => name.endsWith(".test.mjs"))
    .sort()
    .map((name) => `tests/${name}`);
  const logRoot = join(projectRoot, ".sites-runtime", "wrangler", "logs");
  mkdirSync(logRoot, { recursive: true });
  mkdirSync(runtimeTemporaryDirectory, { recursive: true, mode: 0o700 });
  console.log(`[TNGO] Site identity verified. Runtime: ${process.version} ${process.platform}.`);
  runSteps(validationSteps(testFiles, process.env), (step) => spawnSync(process.execPath, step.args, executionOptions(step)));
  console.log("\n[TNGO] All checks passed. No deployment or production data changes were performed.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(); } catch (error) {
    console.error(`[TNGO] ${error.message}`);
    process.exitCode = 1;
  }
}
