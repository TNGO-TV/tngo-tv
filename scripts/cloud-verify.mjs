import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const runtimeTemporaryDirectory = join(projectRoot, ".sites-runtime", "tmp");

// Defaults suit the shared VPS. CI runners may raise them through these variables.
export function testConcurrency(environment = process.env) {
  const value = Number(environment.TNGO_TEST_CONCURRENCY ?? 2);
  return Number.isInteger(value) && value >= 1 && value <= 16 ? value : 2;
}

export function testTimeoutMs(environment = process.env) {
  const value = Number(environment.TNGO_TEST_TIMEOUT_MS ?? 600_000);
  return Number.isInteger(value) && value >= 60_000 && value <= 2_400_000 ? value : 600_000;
}

// CI splits the suite into shards ("N/M", 1 <= N <= M <= 16); every shard together runs every test file.
export function testShard(environment = process.env) {
  const value = environment.TNGO_TEST_SHARD;
  if (value === undefined || value === "") return null;
  const match = /^([1-9][0-9]?)\/([1-9][0-9]?)$/.exec(String(value));
  if (!match || Number(match[1]) > Number(match[2]) || Number(match[2]) > 16)
    throw new Error(`Invalid TNGO_TEST_SHARD: ${value}`);
  return `${match[1]}/${match[2]}`;
}

// CI runs the checks once and the tests in shards: TNGO_VERIFY_PART is "checks", "tests" or unset (both).
export function verifyPart(environment = process.env) {
  const value = environment.TNGO_VERIFY_PART ?? "";
  if (!["", "checks", "tests"].includes(value))
    throw new Error(`Invalid TNGO_VERIFY_PART: ${value}`);
  return value || "all";
}

export function validationSteps(testFiles, environment = {}) {
  if (testFiles.length === 0) throw new Error("No test files found; refusing an empty test run.");
  const shard = testShard(environment);
  const part = verifyPart(environment);
  const checks = [
    {
      name: "Type-check",
      args: ["node_modules/typescript/bin/tsc", "--noEmit", "--incremental", "false"],
      timeout: 120_000,
    },
    {
      name: "Lint",
      args: [
        "node_modules/eslint/bin/eslint.js",
        ".",
        "--ignore-pattern",
        "dist",
        "--ignore-pattern",
        ".next",
        "--ignore-pattern",
        ".sites-runtime",
        "--ignore-pattern",
        ".wrangler",
      ],
      timeout: 120_000,
    },
    {
      name: "Production build",
      args: ["node_modules/vinext/dist/cli.js", "build"],
      timeout: 180_000,
    },
  ];
  // Bound test-file workers on the shared VPS. The larger suite retains a hard ten-minute deadline.
  const tests = {
    name: shard ? `Tests (shard ${shard})` : "Tests",
    args: [
      // Test D1 adapters count trigger-written rows in meta.changes, as Cloudflare D1 does.
      "--import=./tests/support/d1-changes.mjs",
      "--test",
      `--test-concurrency=${testConcurrency(environment)}`,
      ...(shard ? [`--test-shard=${shard}`] : []),
      ...testFiles,
    ],
    timeout: testTimeoutMs(environment),
  };
  return part === "checks" ? checks : part === "tests" ? [tests] : [...checks, tests];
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
    env: {
      ...environment,
      TMPDIR: environment.TMPDIR || runtimeTemporaryDirectory,
      WRANGLER_WRITE_LOGS: "false",
      WRANGLER_LOG_PATH: join(projectRoot, ".sites-runtime", "wrangler", "logs"),
    },
  };
}

export function assertSupportedNodeVersion(version = process.versions.node) {
  const [major, minor, patch] = String(version)
    .replace(/^v/, "")
    .split(".")
    .map((part) => Number(part));
  const ok = major > 22 || (major === 22 && (minor > 23 || (minor === 23 && (patch ?? 0) >= 4)));
  if (!ok) {
    throw new Error(`Node.js 22.23.4+ is required for cloud checks (found ${version}).`);
  }
}

function main() {
  assertSupportedNodeVersion(process.versions.node);
  const testFiles = readdirSync(join(projectRoot, "tests"))
    .filter((name) => name.endsWith(".test.mjs"))
    .sort()
    .map((name) => `tests/${name}`);
  const logRoot = join(projectRoot, ".sites-runtime", "wrangler", "logs");
  mkdirSync(logRoot, { recursive: true });
  mkdirSync(runtimeTemporaryDirectory, { recursive: true, mode: 0o700 });
  console.log(`[TNGO] Runtime: ${process.version} ${process.platform}.`);
  runSteps(validationSteps(testFiles, process.env), (step) =>
    spawnSync(process.execPath, step.args, executionOptions(step)),
  );
  console.log(
    "\n[TNGO] All checks passed. No deployment or production data changes were performed.",
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    main();
  } catch (error) {
    console.error(`[TNGO] ${error.message}`);
    process.exitCode = 1;
  }
}
