import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Scanner titles may interpolate paths, domains, certificate data or source code.
// Never echo them after a denylist scrub: only emit locally owned rule metadata.
// Matches follow MobSF StaticAnalyzer/views/common/appsec.py and Android rule titles.
const SAFE_RULES = [
  [
    "certificate",
    /^Application vulnerable to Janus Vulnerability$/,
    "Application vulnerable to Janus Vulnerability",
  ],
  [
    "certificate",
    /^Application signed with debug certificate$/,
    "Application signed with debug certificate",
  ],
  ["certificate", /^Missing Code Signing certificate$/, "Missing Code Signing certificate"],
  [
    "certificate",
    /^Certificate algorithm (?:might be )?vulnerable to hash collision$/,
    "Certificate algorithm vulnerable to hash collision",
  ],
  [
    "network",
    /^Base config is insecurely configured to permit clear text traffic to all domains/,
    "Base config permits cleartext traffic",
  ],
  [
    "network",
    /^Domain config is insecurely configured to permit clear text traffic/,
    "Domain config permits cleartext traffic",
  ],
  [
    "network",
    /^(?:Base|Domain) config is configured to trust user installed certificates/,
    "Network config trusts user-installed certificates",
  ],
  [
    "network",
    /^(?:Base|Domain) config is configured to trust system certificates/,
    "Network config trusts system certificates",
  ],
  [
    "network",
    /^(?:Base|Domain) config is configured to bypass certificate pinning/,
    "Network config bypasses certificate pinning",
  ],
  [
    "manifest",
    /^App Link assetlinks\.json file not found/,
    "App Link verification file missing or invalid",
  ],
  ["manifest", /^Clear text traffic is Enabled For App/, "Cleartext traffic enabled"],
  ["manifest", /^Debug Enabled For App/, "Application debugging enabled"],
  ["manifest", /^Application Data can be Backed up/, "Application backup enabled or unspecified"],
  [
    "manifest",
    /^App can be installed on a vulnerable (?:unpatched )?Android version/,
    "App supports a vulnerable Android version",
  ],
  ["manifest", /^Application is in Test Mode/, "Application test mode enabled"],
  [
    "manifest",
    /^Activity .* is vulnerable to (?:Android Task Hijacking|StrandHogg)/,
    "Activity vulnerable to task hijacking",
  ],
  ["manifest", /^Launch Mode of activity /, "Activity launch mode is not standard"],
  ["manifest", /^TaskAffinity is set for activity /, "Activity task affinity is set"],
  ["manifest", /^Improper Content Provider Permissions /, "Improper content provider permissions"],
  [
    "manifest",
    /^(?:Activity|Service|Broadcast Receiver|Content Provider|Receiver).*android:exported/,
    "Exported component requires access-control review",
  ],
  ["code", /^Insecure Implementation of SSL\./, "Insecure TLS certificate validation"],
  [
    "code",
    /^Insecure WebView Implementation\. WebView ignores SSL/,
    "WebView ignores TLS certificate errors",
  ],
  [
    "code",
    /^Insecure WebView Implementation\. WebView is configured with MIXED_CONTENT/,
    "WebView allows mixed content",
  ],
  ["code", /^Insecure WebView Implementation\. Execution/, "WebView executes user-controlled code"],
  ["code", /^Remote WebView debugging is enabled\./, "WebView debugging enabled"],
  ["code", /^Debug configuration enabled\./, "Debug configuration enabled"],
  [
    "code",
    /^Ensure that user controlled URLs never reaches the Webview\./,
    "WebView file access enabled",
  ],
  ["code", /^WebView load files from external storage\./, "WebView loads external storage files"],
  [
    "code",
    /^App uses SQLite Database and execute raw SQL query\./,
    "Raw SQL queries require input validation",
  ],
  ["code", /^App can read\/write to External Storage\./, "App accesses external storage"],
  ["code", /^App creates temp file\./, "App creates temporary files"],
  [
    "code",
    /^Hidden elements in view can be used to hide data from user\./,
    "Hidden view elements may expose data",
  ],
  [
    "code",
    /^The App uses an insecure Random Number Generator\./,
    "Insecure random number generator",
  ],
  [
    "code",
    /^Files may contain hardcoded sensitive information/,
    "Potential hardcoded sensitive information",
  ],
  ["code", /^(?:The )?App logs information/, "Application logs information"],
  [
    "code",
    /^(?:The )?App (?:is not obfuscated|does not use obfuscation)/,
    "Application is not obfuscated",
  ],
  ["code", /^IP Address disclosure$/, "IP address disclosure"],
  ["code", /^This App may request root/, "App may request root privileges"],
  [
    "code",
    /^The app uses jackson deserialization library\./,
    "Deserialization requires trusted input",
  ],
  ["code", /^(?:The App uses ECB mode|Calling Cipher.getInstance)/, "Encryption uses ECB mode"],
  [
    "code",
    /^This App uses RSA Crypto without OAEP padding\./,
    "RSA encryption without OAEP padding",
  ],
  [
    "code",
    /^(?:The file or SharedPreference is World|The file is World)/,
    "World-accessible application storage",
  ],
  [
    "code",
    /^(?:Weak Hash algorithm used|MD5 is a weak hash|SHA-1 is a weak hash)/,
    "Weak hash algorithm",
  ],
  ["code", /^Weak Encryption algorithm used/, "Weak encryption algorithm"],
  [
    "code",
    /^The App uses the encryption mode CBC with PKCS5/,
    "CBC padding configuration requires review",
  ],
  ["code", /^The App may use weak IVs/, "Potential predictable initialization vectors"],
  [
    "code",
    /^LocalServerSocket has no built-in authentication\./,
    "Local socket requires authentication",
  ],
  [
    "code",
    /^A React Native @ReactMethod native module performs/,
    "Native bridge file or command access requires validation",
  ],
  ["trackers", /^Application contains Privacy Trackers$/, "Application contains privacy trackers"],
  ["secrets", /^This app may contain hardcoded secrets$/, "Potential hardcoded secrets"],
  ["domains", /^Malicious domain found - /, "Malicious domain detected"],
];
const SAFE_SECTIONS = new Set([
  "certificate",
  "network",
  "manifest",
  "code",
  "trackers",
  "secrets",
  "domains",
  "firebase",
  "permissions",
  "files",
  "binary",
  "macho",
]);

function safeFindingTitles(findings) {
  return findings.slice(0, 50).map((finding) => {
    const section = SAFE_SECTIONS.has(finding?.section) ? finding.section : "unknown";
    // Bound matching work; raw text is used only for classification and never returned.
    const raw = typeof finding?.title === "string" ? finding.title.slice(0, 4096) : "";
    const rule = SAFE_RULES.find(([area, pattern]) => area === section && pattern.test(raw));
    return {
      title: (rule?.[2] ?? "Unrecognized MobSF rule (details withheld)").slice(0, 160),
      section,
    };
  });
}

function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character],
  );
}

export function renderMobSFSummary(result) {
  const list = (items) =>
    "<ul>" +
    items
      .map(({ title, section }) => `<li>${escapeHtml(section)}: ${escapeHtml(title)}</li>`)
      .join("") +
    "</ul>";
  return (
    "<!doctype html><meta charset=utf-8><title>MobSF static summary</title>" +
    "<h1>MobSF static summary</h1><p>High findings: " +
    escapeHtml(result.high) +
    " | Score: " +
    escapeHtml(result.score) +
    " | Passed: " +
    escapeHtml(result.passed) +
    " | Warnings: " +
    escapeHtml(result.warningCount) +
    "</p>" +
    "<h2>High findings (up to 50)</h2>" +
    list(result.highTitles) +
    "<h2>Warnings (up to 50)</h2>" +
    list(result.warningTitles) +
    "<p>Unrecognized rule details are withheld; review the private scanner report.</p>" +
    "<p>Not a MASVS certification.</p>"
  );
}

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
  return {
    high,
    score,
    passed: high === 0 && score >= 85,
    highTitles: safeFindingTitles(appsec.high),
    warningCount: Array.isArray(appsec?.warning) ? appsec.warning.length : 0,
    warningTitles: safeFindingTitles(Array.isArray(appsec?.warning) ? appsec.warning : []),
  };
}

const SHA256_RE = /^[a-f0-9]{64}$/;
const PINNED_IMAGE_RE = /@sha256:[a-f0-9]{64}$/;

function assertPlatformSummary(summary, expectedSha, expectedPlatform, maxAgeMs, now) {
  if (!summary || typeof summary !== "object") {
    throw new Error(`MOBILE_ASSURANCE_MISSING: ${expectedPlatform} assessment is required`);
  }
  if (summary.platform !== expectedPlatform) {
    throw new Error(`MOBILE_ASSURANCE_PLATFORM_MISMATCH: expected ${expectedPlatform}`);
  }
  if (
    summary.passed !== true ||
    summary.high !== 0 ||
    !Number.isFinite(summary.score) ||
    summary.score < 85
  ) {
    throw new Error(
      `MOBILE_ASSURANCE_POLICY_FAILED: ${expectedPlatform} requires score >= 85 and zero high findings`,
    );
  }
  if (!SHA256_RE.test(String(expectedSha ?? "")) || summary.artifactSha256 !== expectedSha) {
    throw new Error(
      `MOBILE_ASSURANCE_DIGEST_MISMATCH: ${expectedPlatform} assessment does not match candidate binary`,
    );
  }
  if (!PINNED_IMAGE_RE.test(String(summary.scannerImage ?? ""))) {
    throw new Error(
      `MOBILE_ASSURANCE_UNPINNED_TOOL: ${expectedPlatform} scanner must be digest-pinned`,
    );
  }
  const assessedMs = Date.parse(String(summary.assessedAt ?? ""));
  if (!Number.isFinite(assessedMs) || assessedMs > now + 60_000 || now - assessedMs > maxAgeMs) {
    throw new Error(`MOBILE_ASSURANCE_STALE: ${expectedPlatform} assessment is expired or undated`);
  }
  if (expectedPlatform === "android") {
    const abis = Array.isArray(summary.abis) ? summary.abis : [];
    if (!abis.includes("arm64-v8a")) {
      throw new Error("MOBILE_ASSURANCE_ABI_COVERAGE: Android assessment must cover arm64-v8a");
    }
  }
}

export function verifyMobileReleaseAssurance({
  androidSummary,
  iosSummary,
  expectedAndroidSha256,
  expectedIosSha256,
  maxAgeDays = 7,
  now = Date.now(),
} = {}) {
  const maxAgeMs = Math.max(1, Number(maxAgeDays)) * 24 * 60 * 60 * 1000;
  assertPlatformSummary(androidSummary, expectedAndroidSha256, "android", maxAgeMs, now);
  assertPlatformSummary(iosSummary, expectedIosSha256, "ios", maxAgeMs, now);
  return {
    passed: true,
    androidSha256: expectedAndroidSha256,
    iosSha256: expectedIosSha256,
    androidScore: androidSummary.score,
    iosScore: iosSummary.score,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [, , input, output] = process.argv;
    const result = evaluateMobSF(JSON.parse(readFileSync(input, "utf8")));
    mkdirSync(output, { recursive: true });
    writeFileSync(join(output, "summary.json"), JSON.stringify(result, null, 2) + "\n");
    writeFileSync(join(output, "summary.html"), renderMobSFSummary(result));
    // JSON avoids Node's nested-object elision and includes every sanitized high title.
    console.log("MobSF static policy:", JSON.stringify(result));
    if (!result.passed) process.exitCode = 2;
  } catch {
    console.error("MobSF static policy failed: missing or invalid report (details redacted)");
    process.exitCode = 1;
  }
}
