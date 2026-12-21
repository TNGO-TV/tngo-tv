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
    body = JSON.stringify({ error: "SIGN_IN_REQUIRED" });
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
    (h) => h.delete("content-security-policy"),
    (h) => h.set("strict-transport-security", "max-age=0"),
    (h) =>
      h.set("content-security-policy", "default-src *; object-src 'none'; frame-ancestors 'self'"),
    (h) => h.set("set-cookie", "private=sentinel"),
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
      JSON.stringify({ error: "SIGN_IN_REQUIRED", privateKey: "sentinel" }),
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
    site: [
      { "@name": "https://tngo.tv", alerts: [] },
      { "@name": "https://shop.tngo.tv", alerts: [] },
    ],
  };
  assert.equal(summarizeZap(report).passed, true);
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
