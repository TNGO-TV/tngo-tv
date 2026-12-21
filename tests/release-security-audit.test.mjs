import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";
import { evaluateMobSF } from "../scripts/security/mobsf-release-gate.mjs";

const require = createRequire(import.meta.url);
const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("release audit is dispatch-only, does not request credentials, and archives only reports", () => {
  const source = read(".github/workflows/release-security-audit.yml");
  const workflow = require("js-yaml").load(source);
  assert.deepEqual(Object.keys(workflow.on), ["workflow_dispatch"]);
  assert.deepEqual(workflow.permissions, { contents: "read" });
  assert.deepEqual(workflow.on.workflow_dispatch.inputs.k6_profile.options, [
    "smoke",
    "load_500",
    "stress_2000",
  ]);
  assert.equal(workflow.on.workflow_dispatch.inputs.k6_profile.default, "smoke");
  assert.doesNotMatch(source, /secrets\.|target_origin|pull_request:|push:/m);
  assert.match(source, /persist-credentials: false/);
  assert.match(source, /k6-summary\.html/);
});

test("MobSF requires valid evidence, zero highs and a score of at least 85", () => {
  const report = (score, findings = []) => ({ appsec: { high: findings, security_score: score } });
  for (const invalid of [
    {},
    { appsec: { high: {}, security_score: 100 } },
    ...["85", 101, -1, NaN, Infinity].map((score) => report(score)),
  ]) {
    assert.throws(() => evaluateMobSF(invalid));
  }
  assert.equal(evaluateMobSF(report(84)).passed, false);
  assert.deepEqual(evaluateMobSF(report(100, [{ secret: "do not export" }])), {
    high: 1,
    score: 100,
    passed: false,
    highTitles: [{ title: "Unrecognized MobSF rule (details withheld)", section: "unknown" }],
    warningCount: 0,
    warningTitles: [],
  });
  assert.equal(evaluateMobSF(report(85)).passed, true);
  assert.equal(evaluateMobSF(report(100)).passed, true);
});

test("MobSF emits bounded rule metadata without echoing paths, source, values or unrecognized titles", () => {
  const report = {
    appsec: {
      security_score: 45,
      high: [
        {
          title: "Application vulnerable to Janus Vulnerability",
          section: "certificate",
          description: "sentinel-description",
          files: ["/private/sentinel.java"],
          code: "sentinel-code",
        },
        {
          title:
            "App Link assetlinks.json file not found[android:name=sentinel-name][android:host=sentinel-host]",
          section: "manifest",
        },
        {
          title: "<script>sentinel-secret</script> /private/sentinel.java password=sentinel-value",
          section: "code",
        },
        { title: "sentinel-plain-secret", section: "/private/sentinel-section" },
        null,
        ...Array.from({ length: 60 }, () => ({
          title: "Application signed with debug certificate",
          section: "certificate",
        })),
      ],
      warning: Array.from({ length: 51 }, () => ({
        title: "Base config is configured to trust system certificates",
        section: "network",
        description: "sentinel-warning",
      })),
    },
  };
  const result = evaluateMobSF(report);
  assert.equal(result.high, 65);
  assert.equal(result.warningCount, 51);
  assert.equal(result.highTitles.length, 50);
  assert.equal(result.warningTitles.length, 50);
  assert.equal(result.passed, false);
  assert.deepEqual(result.highTitles[0], {
    title: "Application vulnerable to Janus Vulnerability",
    section: "certificate",
  });
  assert.deepEqual(result.highTitles[1], {
    title: "App Link verification file missing or invalid",
    section: "manifest",
  });
  const serialized = JSON.stringify(result).toLowerCase();
  for (const forbidden of ["sentinel", "private", "<script>"]) {
    assert.ok(!serialized.includes(forbidden));
  }
  for (const finding of [...result.highTitles, ...result.warningTitles]) {
    assert.deepEqual(Object.keys(finding), ["title", "section"]);
    assert.ok(finding.title.length <= 160 && finding.section.length <= 160);
  }
  report.appsec.warning = {};
  assert.equal(evaluateMobSF(report).warningCount, 0);
  assert.deepEqual(evaluateMobSF(report).warningTitles, []);
  report.appsec.high = [{ title: "x".repeat(10000), section: "code" }];
  assert.equal(
    evaluateMobSF(report).highTitles[0].title,
    "Unrecognized MobSF rule (details withheld)",
  );
});

test("MobSF HTML escapes titles and sections as defense in depth", async () => {
  const { renderMobSFSummary } = await import("../scripts/security/mobsf-release-gate.mjs");
  const html = renderMobSFSummary({
    high: 1,
    score: 45,
    passed: false,
    warningCount: 2,
    highTitles: [{ title: "<script>\"rule\" & 'title'</script>", section: "<manifest>" }],
    warningTitles: [{ title: "<warning>", section: "code & network" }],
  });
  const lowerHtml = html.toLowerCase();
  for (const forbidden of ["<script>", "<manifest>", "<warning>"]) {
    assert.ok(!lowerHtml.includes(forbidden));
  }
  assert.match(html, /&lt;script&gt;&quot;rule&quot; &amp; &#39;title&#39;&lt;\/script&gt;/);
  assert.match(html, /&lt;manifest&gt;/);
  assert.match(html, /code &amp; network: &lt;warning&gt;/);
  assert.match(html, /Warnings: 2/);
});

test("MobSF CLI archives and prints only sanitized metadata, preserving failing exit codes", async () => {
  const fs = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const { spawnSync } = await import("node:child_process");
  const root = fs.mkdtempSync(join(tmpdir(), "mobsf-summary-"));
  try {
    const input = join(root, "report.json");
    const output = join(root, "summary");
    const run = (appsec) => {
      fs.writeFileSync(input, JSON.stringify({ appsec }));
      return spawnSync(
        process.execPath,
        [
          fileURLToPath(new URL("../scripts/security/mobsf-release-gate.mjs", import.meta.url)),
          input,
          output,
        ],
        { encoding: "utf8" },
      );
    };
    const result = run({
      security_score: 100,
      high: [
        {
          title: "Application vulnerable to Janus Vulnerability",
          section: "certificate",
          description: "sentinel-code",
        },
      ],
      warning: [{ title: "/private/sentinel", section: "sentinel" }],
    });
    assert.equal(result.status, 2);
    const json = fs.readFileSync(join(output, "summary.json"), "utf8");
    const html = fs.readFileSync(join(output, "summary.html"), "utf8");
    assert.equal(JSON.parse(json).warningCount, 1);
    for (const value of [json, html, result.stdout, result.stderr])
      assert.doesNotMatch(value, /sentinel/);
    for (const value of [json, html, result.stdout])
      assert.match(value, /Application vulnerable to Janus Vulnerability/);
    assert.equal(run({ high: [], security_score: 84 }).status, 2);
    assert.equal(run({ high: [], security_score: 85 }).status, 0);
    assert.equal(run({ high: [], security_score: "sentinel" }).status, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("k6 keeps strict latency, error and zero-5xx gates on the isolated runner", () => {
  const source = read("scripts/load/tngo-k6-scale.js");
  assert.match(source, /p\(95\)<800/);
  assert.match(source, /rate<0\.001/);
  assert.match(source, /"checks\{gate:no_5xx\}": \["rate==1"\]/);
  assert.match(source, /tngo-synthetic-v1:/);
  assert.match(source, /maxRedirects: 0/);
});

import {
  passiveUrls,
  passivePaths,
  checkTarget,
  captureLocalResponses,
  checkNoPrivateData,
  captureResponses,
  checkAnonymousResponse,
} from "../scripts/security/capture-passive-responses.mjs";
import { summarizeZap } from "../scripts/security/zap-passive-summary.mjs";

const safeHeaders = () =>
  new Headers({
    "content-type": "text/html",
    "content-security-policy":
      "default-src 'self'; object-src 'none'; frame-ancestors 'self'; script-src 'self'",
    "strict-transport-security": "max-age=31536000; includeSubDomains",
    "x-content-type-options": "nosniff",
    "x-frame-options": "SAMEORIGIN",
    "permissions-policy": "camera=(), microphone=(), geolocation=(), usb=()",
    "referrer-policy": "same-origin",
    "cache-control": "no-store",
  });
function anonymousResponse(url) {
  const headers = safeHeaders();
  let status = 200,
    body = "<html><title>Public page</title></html>";
  if (url.endsWith("/api/auth/session")) {
    headers.set("content-type", "application/json");
    body = JSON.stringify({ signedIn: false, userId: null, expiresAt: null });
  }
  if (url.endsWith("/api/social/e2ee")) {
    headers.set("content-type", "application/json");
    status = 401;
    body = JSON.stringify({ error: "AUTHENTICATION_REQUIRED" });
  }
  return new Response(body, { status, headers });
}

test("passive capture sends exactly the allowlisted anonymous GETs without following redirects or executing content", async () => {
  const calls = [];
  const result = await captureResponses(
    async (url, options) => {
      calls.push({ url, options });
      return anonymousResponse(url);
    },
    async () => {},
  );
  assert.equal(calls.length, 11);
  assert.deepEqual(
    calls.map((r) => r.url),
    passiveUrls,
  );
  for (const { options } of calls) {
    assert.equal(options.method, "GET");
    assert.equal(options.redirect, "manual");
    assert.equal(options.credentials, "omit");
    assert.deepEqual(options.headers, { Accept: "text/html, application/json" });
    assert.equal(options.body, undefined);
  }
  assert.equal(result.summary.passed, true);
  assert.equal(result.har.log.entries.length, 11);
  const redirected = await captureResponses(
    async () =>
      new Response("", { status: 302, headers: { location: "https://example.invalid/" } }),
    async () => {},
  );
  assert.equal(redirected.summary.passed, false);
  assert.equal(redirected.har, null);
  assert.equal(redirected.summary.checked, 11);
  await assert.rejects(
    captureResponses(
      async () => new Response("x".repeat(2 * 1024 * 1024 + 1)),
      async () => {},
    ),
  );
});

test("passive response gates reject headers, unsafe cookies and signed-in or private anonymous data", async () => {
  for (const change of [
    ...[
      "content-security-policy",
      "strict-transport-security",
      "x-frame-options",
      "x-content-type-options",
      "referrer-policy",
      "permissions-policy",
    ].map((name) => (h) => h.delete(name)),
    (h) => h.set("permissions-policy", "camera=*, microphone=(), geolocation=(), usb=()"),
    (h) => h.set("x-frame-options", "ALLOWALL"),
    (h) => h.set("cf-mitigated", "challenge"),
    (h) => h.set("strict-transport-security", "max-age=0"),
    (h) =>
      h.set("content-security-policy", "default-src *; object-src 'none'; frame-ancestors 'self'"),
    ...["Secure", "HttpOnly", "SameSite=Strict"].map(
      (flag) => (h) =>
        h.set(
          "set-cookie",
          "private=sentinel; Secure; HttpOnly; SameSite=Strict".replace("; " + flag, ""),
        ),
    ),
    (h) => h.set("set-cookie", "private=sentinel; Secure; HttpOnly; SameSite=None"),
    (h) => h.set("set-cookie", "private=sentinel; Secure; HttpOnly; SameSite=Lax; Domain=tngo.tv"),
    (h) => h.set("access-control-allow-origin", "*"),
  ]) {
    const headers = safeHeaders();
    change(headers);
    assert.throws(() => checkAnonymousResponse(passiveUrls[0], 200, headers, ""));
  }
  const headers = safeHeaders();
  headers.set("content-type", "application/json");
  assert.throws(() =>
    checkAnonymousResponse(
      "https://tngo.tv/api/auth/session",
      200,
      headers,
      JSON.stringify({ signedIn: true, userId: "sentinel", expiresAt: null }),
    ),
  );
  assert.throws(() =>
    checkAnonymousResponse(
      "https://tngo.tv/api/social/e2ee",
      401,
      headers,
      JSON.stringify({ error: "AUTHENTICATION_REQUIRED", privateKey: "sentinel" }),
    ),
  );
});

test("ZAP has only offline import/passive/report jobs and has no network namespace", () => {
  const plan = require("js-yaml").load(read("scripts/security/zap-passive-plan.yaml"));
  assert.deepEqual(
    plan.jobs.map((j) => j.type),
    ["passiveScan-config", "import", "passiveScan-wait", "report", "exitStatus"],
  );
  assert.equal(plan.jobs[1].parameters.sendRequests, false);
  assert.equal(plan.jobs[1].parameters.maxMessages, 11);
  assert.deepEqual(
    plan.jobs[1].tests.map((t) => t.url),
    passiveUrls,
  );
  assert.ok(
    plan.jobs[1].tests.every(
      (t) => t.type === "url" && t.operator === "and" && t.onFail === "error",
    ),
  );
  assert.equal(plan.jobs[4].parameters.errorLevel, "Medium");
  assert.equal(plan.env.parameters.failOnWarning, true);
  const wrapper = read("scripts/security/owasp-zap-api-scan.sh");
  assert.match(wrapper, /--network none/);
  assert.match(wrapper, /ghcr\.io\/zaproxy\/zaproxy:stable/);
  const workflow = read(".github/workflows/release-security-audit.yml");
  assert.match(workflow, /run_zap:/);
  assert.doesNotMatch(workflow, /path:.*(?:capture\.har|zap-private|mobsf-private)/);
});

test("ZAP summary fails closed on missing evidence and exports no response content", () => {
  const report = {
    site: [{ "@name": "https://tngo.tv", alerts: [] }],
  };
  assert.equal(summarizeZap(report).passed, true);
  for (const status of [1, 2, 124, 137]) {
    assert.equal(summarizeZap(report, status).passed, false);
    assert.equal(summarizeZap(report, status).scannerExitCode, status);
  }
  for (const status of [-1, 256, NaN, "0"]) assert.throws(() => summarizeZap(report, status));
  assert.throws(() => summarizeZap({}));
  assert.throws(() => summarizeZap({ site: [] }));
  for (const riskcode of ["2", "3"]) {
    const copy = structuredClone(report);
    copy.site[0].alerts.push({
      pluginid: "10001",
      riskcode,
      instances: [{ evidence: "sentinel-cookie-secret" }],
      desc: "sentinel-private-body",
    });
    const result = summarizeZap(copy);
    assert.equal(result.passed, false);
    assert.doesNotMatch(JSON.stringify(result), /sentinel/);
  }
});

test(
  "local real-build capture runs all eleven anonymous routes with isolated D1 and no outbound calls",
  { timeout: 120_000 },
  async () => {
    const result = await captureLocalResponses(async () => {});
    assert.equal(result.summary.target, "local_build");
    assert.equal(result.summary.checked, 11);
    assert.equal(result.summary.passed, true, JSON.stringify(result.summary));
    assert.deepEqual(
      result.har.log.entries.map((e) => new URL(e.request.url).pathname),
      passivePaths,
    );
    assert.ok(result.har.log.entries.some((e) => e.response.content.text.includes("TNGO")));
    assert.doesNotMatch(JSON.stringify(result.har), /privacy@tngo.tv/);
  },
);

test("public mode is explicit, fixed-scope and rejects challenge pages without bypass", async () => {
  assert.equal(checkTarget("local_build"), "local_build");
  assert.equal(checkTarget("public_origin"), "public_origin");
  for (const mode of ["https://tngo.tv", "localhost", "", undefined])
    assert.throws(() => checkTarget(mode));
  await assert.rejects(captureResponses());
  assert.deepEqual(passivePaths, [
    "/",
    "/sign-in",
    "/sign-up",
    "/account/delete",
    "/api/auth/session",
    "/api/social/e2ee",
    "/social/security",
    "/watch",
    "/social",
    "/calendar",
    "/shop",
  ]);
  for (const body of [
    "<title>Just a moment...</title>",
    "<script>window._cf_chl_opt={}</script>",
    '<script src="/cdn-cgi/challenge-platform/a.js"></script>',
  ]) {
    const result = await captureResponses(
      async () => new Response(body, { headers: safeHeaders() }),
      async () => {},
      "public_origin",
    );
    assert.equal(result.summary.passed, false);
    assert.equal(result.har, null);
  }
  for (const url of [
    "https://shop.tngo.tv/",
    "https://tngo.tv/sign-in?next=/",
    "https://example.invalid/",
  ]) {
    assert.throws(() => checkAnonymousResponse(url, 200, safeHeaders(), ""));
  }
});

test("auth pages and APIs require no-store; PII fails before HAR and cookie values are redacted", async () => {
  for (const path of [
    "/sign-in",
    "/sign-up",
    "/account/delete",
    "/api/auth/session",
    "/api/social/e2ee",
  ]) {
    const url = "https://tngo.tv" + path,
      response = anonymousResponse(url);
    response.headers.set("cache-control", "public, max-age=3600");
    assert.throws(() => checkAnonymousResponse(url, response.status, response.headers, ""));
  }
  for (const text of [
    "person@example.test",
    "person&#64;example.test",
    '{"userId":"private-user"}',
    '{"phone":"12345"}',
    '{"address":"private"}',
    '{"privateKey":"private"}',
    '{\\"email\\":\\"private\\"}',
    "Bearer secret",
    "tel:+27123456789",
  ]) {
    assert.throws(() => checkNoPrivateData(text));
    const result = await captureResponses(
      async () => new Response(text, { headers: safeHeaders() }),
      async () => {},
    );
    assert.equal(result.har, null);
    assert.doesNotMatch(JSON.stringify(result.summary), /private-user|person@/);
  }
  const result = await captureResponses(
    async (url) => {
      const response = anonymousResponse(url);
      response.headers.append(
        "set-cookie",
        "__Host-safe=sentinel-secret; Path=/; Secure; HttpOnly; SameSite=Strict",
      );
      response.headers.set("x-request-id", "sentinel-correlation");
      return response;
    },
    async () => {},
  );
  assert.equal(result.summary.passed, true);
  assert.doesNotMatch(JSON.stringify(result.har), /sentinel/);
  assert.match(JSON.stringify(result.har), /Secure; HttpOnly; SameSite=Strict/);
});

test("passive workflow defaults local, permits only explicit public mode and bounds foreground Docker", () => {
  const workflow = require("js-yaml").load(read(".github/workflows/release-security-audit.yml"));
  assert.deepEqual(workflow.on.workflow_dispatch.inputs.passive_target.options, [
    "local_build",
    "public_origin",
  ]);
  assert.equal(workflow.on.workflow_dispatch.inputs.passive_target.default, "local_build");
  const job = workflow.jobs["owasp-zap-passive"];
  assert.equal(job["timeout-minutes"], 30);
  assert.ok(job.steps.some((s) => s.run === "npm run install:ci"));
  const wrapper = read("scripts/security/owasp-zap-api-scan.sh");
  assert.match(wrapper, /TARGET="\$\{3:-local_build\}"/);
  assert.match(wrapper, /if ! timeout[^\n]+capture-passive-responses/);
  assert.match(wrapper, /timeout --signal=TERM --kill-after=15s 10m docker run --rm/);
  assert.match(wrapper, /zap.sh -cmd -dir \/zap\/wrk\/home -autorun/);
  assert.doesNotMatch(wrapper, /docker run[^\n]+(?:--detach| -d )/);
  assert.match(wrapper, /trap cleanup EXIT/);
  assert.match(wrapper, /docker rm -f/);
  assert.ok(wrapper.indexOf("npm run build") < wrapper.indexOf("capture-passive-responses.mjs"));
});

test("ZAP report rejects wrong origins, malformed risk evidence and every High/Medium finding", () => {
  const report = { site: [{ "@name": "https://tngo.tv", alerts: [] }] };
  for (const riskcode of ["0", "1", "2", "3"]) {
    const copy = structuredClone(report);
    copy.site[0].alerts = [{ pluginid: "10001", riskcode, instances: [{}] }];
    assert.equal(summarizeZap(copy).passed, Number(riskcode) < 2);
  }
  for (const site of [
    [],
    [{ "@name": "http://127.0.0.1", alerts: [] }],
    [...report.site, ...report.site],
  ])
    assert.throws(() => summarizeZap({ site }));
  for (const alert of [
    { pluginid: "oops", riskcode: "1", instances: [{}] },
    { pluginid: "1", riskcode: "4", instances: [{}] },
    { pluginid: "1", riskcode: "2", instances: [] },
  ]) {
    assert.throws(() => summarizeZap({ site: [{ ...report.site[0], alerts: [alert] }] }));
  }
});

// Process doubles exercise the shell failure paths, never scanner effectiveness.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

test("passive wrapper stops before ZAP on invalid capture and tears down on scanner failure or timeout", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "zap-wrapper-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const bin = join(dir, "bin"),
    trace = join(dir, "trace");
  mkdirSync(bin);
  function executable(name, source) {
    writeFileSync(join(bin, name), "#!/bin/bash\nset -eu\n" + source, { mode: 0o700 });
  }
  executable("npm", 'echo "build $*" >> "$TRACE"\n');
  executable(
    "node",
    `
if [[ "$1" == */capture-passive-responses.mjs ]]; then
  echo "capture $4" >> "$TRACE"
  echo "$2" > "$TRACE.private"
  printf '{}' > "$2/capture.har"
  exit "\${CAPTURE_STATUS:-0}"
fi
if [[ "$1" == */zap-passive-summary.mjs ]]; then
  echo summary >> "$TRACE"
  exec "$REAL_NODE" "$@"
fi
exit 90
`,
  );
  executable(
    "docker",
    `
echo "docker $*" >> "$TRACE"
if [[ "$1" == run ]]; then
  private=$(cat "$TRACE.private")
  if [[ "\${MISSING_REPORT:-0}" == 0 ]]; then
    printf '{"site":[{"@name":"https://tngo.tv","alerts":[]}]}' > "$private/zap-private.json"
  fi
  exit "\${SCAN_STATUS:-0}"
fi
`,
  );
  executable(
    "timeout",
    `
echo "timeout $1 $2 $3 $4" >> "$TRACE"
shift 3
if [[ "$1" == docker && "$2" == run && "\${SCAN_TIMEOUT:-0}" == 1 ]]; then exit 124; fi
exec "$@"
`,
  );
  const run = (env = {}, args = []) => {
    rmSync(trace, { force: true });
    mkdirSync(join(dir, "summary"), { recursive: true });
    writeFileSync(join(dir, "summary", "zap.json"), '{"passed":true,"stale":true}');
    const result = spawnSync(
      "bash",
      [
        "scripts/security/owasp-zap-api-scan.sh",
        "--passive-capture",
        join(dir, "summary"),
        ...args,
      ],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: bin + ":" + process.env.PATH,
          TRACE: trace,
          REAL_NODE: process.execPath,
          ...env,
        },
        timeout: 10_000,
      },
    );
    return { result, calls: existsSync(trace) ? readFileSync(trace, "utf8") : "" };
  };
  for (const env of [
    { CAPTURE_STATUS: "1" },
    { SCAN_STATUS: "1" },
    { SCAN_TIMEOUT: "1" },
    { MISSING_REPORT: "1" },
    {},
  ]) {
    const { result, calls } = run(env);
    assert.equal(result.status, Object.keys(env).length ? 1 : 0, result.stderr);
    assert.match(calls, /capture local_build/);
    assert.match(calls, /docker rm -f tngo-zap-passive-/);
    assert.equal(existsSync(readFileSync(trace + ".private", "utf8").trim()), false);
    if (env.CAPTURE_STATUS) {
      assert.doesNotMatch(calls, /docker run|summary/);
      assert.equal(existsSync(join(dir, "summary", "zap.json")), false);
    } else if (!env.SCAN_TIMEOUT)
      assert.match(calls, /docker run --rm .*--network none .*zap.sh -cmd .* -autorun/);
    assert.match(calls, /timeout --signal=TERM --kill-after=10s 5m node/);
  }
  const publicRun = run({}, ["public_origin"]);
  assert.equal(publicRun.result.status, 0);
  assert.match(publicRun.calls, /capture public_origin/);
  assert.doesNotMatch(publicRun.calls, /build/);
  const invalid = run({}, ["https://example.invalid"]);
  assert.equal(invalid.result.status, 2);
  assert.equal(invalid.calls, "");
});
